const crypto = require('crypto');
const request = require('supertest');
const app = require('../src/app');
const prisma = require('../src/config/prisma');
const config = require('../src/config');

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const GENERIC_MESSAGE = 'If an account with this email exists, we have sent a password reset link';
const INVALID_LINK = 'Reset link is invalid or has expired';

/** The reset email is sent in the background, so tests wait for its effects. */
const waitFor = async (condition, timeoutMs = 3000) => {
  const start = Date.now();
  for (;;) {
    if (await condition()) return;
    if (Date.now() - start > timeoutMs) throw new Error('waitFor: timed out');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

describe('Password reset (issues #30, #44)', () => {
  let counter = 0;
  const generateEmail = () =>
    `reset_${Date.now()}_${++counter}_${Math.random().toString(36).slice(2, 7)}@test.watertracker.dev`;

  const signup = async (password = 'oldPassword1') => {
    const email = generateEmail();
    const res = await request(app).post('/api/auth/signup').send({ email, password });
    return { email, password, token: res.body.token };
  };

  const forgot = (email) => request(app).post('/api/auth/forgot-password').send({ email });
  const reset = (token, password) =>
    request(app).post('/api/auth/reset-password').send({ token, password });
  const getUser = (email) => prisma.user.findUnique({ where: { email } });

  const originalMail = { ...config.mail };
  const originalEnv = process.env.NODE_ENV;

  /** Turns on the Brevo path with a mocked fetch (the "substituted mail"); returns the mock. */
  const mockBrevo = (response = { ok: true, status: 201, text: async () => '' }) => {
    config.mail.brevoApiKey = 'test-brevo-key';
    config.mail.fromEmail = 'noreply@watertracker.dev';
    return jest.spyOn(global, 'fetch').mockResolvedValue(response);
  };

  /** Pulls the raw token out of the n-th email sent to Brevo. */
  const tokenFromEmail = (fetchMock, n = 0) => {
    const body = JSON.parse(fetchMock.mock.calls[n][1].body);
    return body.textContent.match(/reset-password\?token=([a-f0-9]{64})/)[1];
  };

  /** Requests a link and returns the raw token from the mocked email. */
  const requestLink = async (email, fetchMock) => {
    const before = fetchMock.mock.calls.length;
    await forgot(email);
    await waitFor(() => fetchMock.mock.calls.length > before);
    return tokenFromEmail(fetchMock, before);
  };

  /** Moves the last "email sent" moment back, as if the cooldown had passed. */
  const skipCooldown = (email) =>
    prisma.user.update({
      where: { email },
      data: { resetPasswordSentAt: new Date(Date.now() - 2 * 60 * 1000) },
    });

  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: '@test.watertracker.dev' } } });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.assign(config.mail, originalMail);
    process.env.NODE_ENV = originalEnv;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: '@test.watertracker.dev' } } });
    await prisma.$disconnect();
  });

  describe('normal recovery scenario (test DB, mocked mail)', () => {
    it('request link → open it → set new password → sign in with it', async () => {
      const { email, password: oldPassword, token: oldSession } = await signup();
      const fetchMock = mockBrevo();

      const forgotRes = await forgot(email);
      expect(forgotRes.statusCode).toBe(200);
      expect(forgotRes.body).toEqual({ message: GENERIC_MESSAGE });

      await waitFor(() => fetchMock.mock.calls.length === 1);
      const [url, options] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.brevo.com/v3/smtp/email');
      expect(options.headers['api-key']).toBe('test-brevo-key');
      const body = JSON.parse(options.body);
      expect(body.to).toEqual([{ email }]);
      expect(body.sender.email).toBe('noreply@watertracker.dev');
      const rawToken = tokenFromEmail(fetchMock);
      const clientUrl = config.clientUrl.split(',')[0].trim();
      expect(body.htmlContent).toContain(`${clientUrl}/reset-password?token=${rawToken}`);

      // only the hash is stored
      const stored = await getUser(email);
      expect(stored.resetPasswordToken).toBe(sha256(rawToken));
      expect(stored.resetPasswordSentAt).toBeInstanceOf(Date);

      const resetRes = await reset(rawToken, 'brandNewPass9');
      expect(resetRes.statusCode).toBe(200);
      expect(resetRes.body).toEqual({ message: 'Password has been changed' });

      const after = await getUser(email);
      expect(after.resetPasswordToken).toBeNull();
      expect(after.resetPasswordExpires).toBeNull();
      // Consuming a reset link does not clear or restart the resend cooldown.
      expect(after.resetPasswordSentAt).toEqual(stored.resetPasswordSentAt);
      expect(after.token).toBeNull();

      const current = await request(app)
        .get('/api/users/current')
        .set('Authorization', `Bearer ${oldSession}`);
      expect(current.statusCode).toBe(401);

      const oldSignin = await request(app).post('/api/auth/signin').send({ email, password: oldPassword });
      expect(oldSignin.statusCode).toBe(401);
      const newSignin = await request(app).post('/api/auth/signin').send({ email, password: 'brandNewPass9' });
      expect(newSignin.statusCode).toBe(200);
    });

    it('works with a case- and space-insensitive email', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();
      await forgot(`  ${email.toUpperCase()} `);
      await waitFor(() => fetchMock.mock.calls.length === 1);
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).to).toEqual([{ email }]);
    });
  });

  describe('single-use link', () => {
    it('the same link cannot be used a second time', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();
      const rawToken = await requestLink(email, fetchMock);

      expect((await reset(rawToken, 'brandNewPass9')).statusCode).toBe(200);
      const second = await reset(rawToken, 'anotherPass99');
      expect(second.statusCode).toBe(400);
      expect(second.body.message).toBe(INVALID_LINK);

      const signin = await request(app).post('/api/auth/signin').send({ email, password: 'brandNewPass9' });
      expect(signin.statusCode).toBe(200);
    });

    it('parallel requests with the same link succeed exactly once', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();
      const rawToken = await requestLink(email, fetchMock);

      const passwords = ['parallelPassA1', 'parallelPassB2', 'parallelPassC3', 'parallelPassD4', 'parallelPassE5'];
      const results = await Promise.all(passwords.map((p) => reset(rawToken, p)));
      const ok = results.filter((r) => r.statusCode === 200);
      const rejected = results.filter((r) => r.statusCode === 400);
      expect(ok).toHaveLength(1);
      expect(rejected).toHaveLength(passwords.length - 1);

      // exactly one of the passwords works
      const signins = [];
      for (const password of passwords) {
        const res = await request(app).post('/api/auth/signin').send({ email, password });
        signins.push(res.statusCode);
      }
      expect(signins.filter((code) => code === 200)).toHaveLength(1);
    });

    it('a newer link cancels the older one', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();
      const firstToken = await requestLink(email, fetchMock);
      await skipCooldown(email);
      const secondToken = await requestLink(email, fetchMock);

      expect(secondToken).not.toBe(firstToken);
      expect((await reset(firstToken, 'brandNewPass9')).statusCode).toBe(400);
      expect((await reset(secondToken, 'brandNewPass9')).statusCode).toBe(200);
    });

    it('returns 400 for an expired link', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();
      const rawToken = await requestLink(email, fetchMock);
      await prisma.user.update({ where: { email }, data: { resetPasswordExpires: new Date(Date.now() - 1000) } });

      const res = await reset(rawToken, 'brandNewPass9');
      expect(res.statusCode).toBe(400);
      expect(res.body.message).toBe(INVALID_LINK);
    });

    it('returns 400 for an unknown token', async () => {
      const res = await reset(crypto.randomBytes(32).toString('hex'), 'brandNewPass9');
      expect(res.statusCode).toBe(400);
      expect(res.body.message).toBe(INVALID_LINK);
    });
  });

  describe('cooldown between emails', () => {
    it('a second request within a minute sends nothing and keeps the link', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();
      const rawToken = await requestLink(email, fetchMock);

      const res = await forgot(email);
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ message: GENERIC_MESSAGE });
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect((await getUser(email)).resetPasswordToken).toBe(sha256(rawToken));
    });

    it('parallel requests send exactly one email', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();

      const results = await Promise.all(Array.from({ length: 8 }, () => forgot(email)));
      results.forEach((r) => {
        expect(r.statusCode).toBe(200);
        expect(r.body).toEqual({ message: GENERIC_MESSAGE });
      });
      await waitFor(() => fetchMock.mock.calls.length >= 1);
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // the emailed link is the one stored
      expect((await getUser(email)).resetPasswordToken).toBe(sha256(tokenFromEmail(fetchMock)));
    });

    it('a new email can be sent once the minute has passed', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();
      await requestLink(email, fetchMock);
      await skipCooldown(email);
      await requestLink(email, fetchMock);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('same response when the mail fails', () => {
    it('answers 200 with the generic message, logs the error and cancels the link', async () => {
      const { email } = await signup();
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const fetchMock = mockBrevo({ ok: false, status: 401, text: async () => 'Key not found' });

      const res = await forgot(email);
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ message: GENERIC_MESSAGE });

      await waitFor(async () => (await getUser(email)).resetPasswordToken === null);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith('[requestPasswordReset] email failed:', expect.stringContaining('401'));
      const user = await getUser(email);
      expect(user.resetPasswordExpires).toBeNull();
      expect(user.resetPasswordSentAt).toBeInstanceOf(Date); // cooldown still applies
    });

    it('answers the same when fetch itself throws (network error)', async () => {
      const { email } = await signup();
      jest.spyOn(console, 'error').mockImplementation(() => {});
      mockBrevo();
      global.fetch.mockRejectedValue(new Error('getaddrinfo ENOTFOUND api.brevo.com'));

      const res = await forgot(email);
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ message: GENERIC_MESSAGE });
      await waitFor(async () => (await getUser(email)).resetPasswordToken === null);
    });

    it('known email with failing mail and unknown email get identical responses', async () => {
      const { email } = await signup();
      jest.spyOn(console, 'error').mockImplementation(() => {});
      mockBrevo({ ok: false, status: 500, text: async () => 'down' });

      const known = await forgot(email);
      const unknown = await forgot(generateEmail());
      expect(known.statusCode).toBe(unknown.statusCode);
      expect(known.body).toEqual(unknown.body);
      await waitFor(async () => (await getUser(email)).resetPasswordToken === null);
    });

    it('logs the cleanup error if cancelling the link also fails', async () => {
      const { email } = await signup();
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      mockBrevo({ ok: false, status: 500, text: async () => 'down' });
      const realUpdateMany = prisma.user.updateMany.bind(prisma.user);
      let calls = 0;
      jest.spyOn(prisma.user, 'updateMany').mockImplementation((args) => {
        calls += 1;
        return calls === 1 ? realUpdateMany(args) : Promise.reject(new Error('db down'));
      });

      const res = await forgot(email);
      expect(res.statusCode).toBe(200);
      await waitFor(() => errorSpy.mock.calls.some((c) => c[0] === '[requestPasswordReset] cleanup failed:'));
    });
  });

  describe('without Brevo configured', () => {
    it('prints the link to the console in development', async () => {
      const { email } = await signup();
      process.env.NODE_ENV = 'development';
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      const fetchSpy = jest.spyOn(global, 'fetch');

      const res = await forgot(email);
      expect(res.statusCode).toBe(200);
      await waitFor(() => logSpy.mock.calls.length > 0);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith(expect.stringMatching(/reset-password\?token=[a-f0-9]{64}/));
    });

    it('warns in production', async () => {
      const { email } = await signup();
      process.env.NODE_ENV = 'production';
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      const res = await forgot(email);
      expect(res.statusCode).toBe(200);
      await waitFor(() => warnSpy.mock.calls.length > 0);
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('email was not sent'));
    });
  });

  describe('validation', () => {
    it('forgot-password: 400 for a missing or invalid email', async () => {
      expect((await request(app).post('/api/auth/forgot-password').send({})).statusCode).toBe(400);
      expect((await forgot('nope')).statusCode).toBe(400);
    });

    it('forgot-password: unknown email gets the generic 200 and nothing is sent', async () => {
      const fetchMock = mockBrevo();
      const res = await forgot(generateEmail());
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ message: GENERIC_MESSAGE });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('reset-password: 400 for an invalid body', async () => {
      const validToken = crypto.randomBytes(32).toString('hex');
      const cases = [
        {},
        { token: validToken },
        { token: 'not-a-hex-token', password: 'brandNewPass9' },
        { token: validToken, password: 'short' },
        { token: validToken, password: 'x'.repeat(65) },
      ];
      for (const body of cases) {
        const res = await request(app).post('/api/auth/reset-password').send(body);
        expect(res.statusCode).toBe(400);
      }
    });
  });
});
