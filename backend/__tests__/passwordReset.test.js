const crypto = require('crypto');
const request = require('supertest');
const app = require('../src/app');
const prisma = require('../src/config/prisma');
const config = require('../src/config');

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const GENERIC_MESSAGE = 'If an account with this email exists, we have sent a password reset link';

describe('Password reset (issue #30)', () => {
  let counter = 0;
  const generateEmail = () =>
    `reset_${Date.now()}_${++counter}_${Math.random().toString(36).slice(2, 7)}@test.watertracker.dev`;

  const signup = async (password = 'oldPassword1') => {
    const email = generateEmail();
    const res = await request(app).post('/api/auth/signup').send({ email, password });
    return { email, password, token: res.body.token };
  };

  const originalMail = { ...config.mail };
  const originalEnv = process.env.NODE_ENV;

  /** Turns on the Brevo path with a mocked fetch; returns the mock. */
  const mockBrevo = (response = { ok: true, status: 201, text: async () => '' }) => {
    config.mail.brevoApiKey = 'test-brevo-key';
    config.mail.fromEmail = 'noreply@watertracker.dev';
    return jest.spyOn(global, 'fetch').mockResolvedValue(response);
  };

  /** Pulls the raw token out of the link in the email body sent to Brevo. */
  const tokenFromEmail = (fetchMock) => {
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    return body.textContent.match(/reset-password\?token=([a-f0-9]{64})/)[1];
  };

  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: '@test.watertracker.dev' } } });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    Object.assign(config.mail, originalMail);
    process.env.NODE_ENV = originalEnv;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: '@test.watertracker.dev' } } });
    await prisma.$disconnect();
  });

  describe('POST /api/auth/forgot-password', () => {
    it('returns the same 200 message for an unknown email and sends nothing', async () => {
      const fetchMock = mockBrevo();
      const res = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: generateEmail() });

      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ message: GENERIC_MESSAGE });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('stores only a hash of the token with an expiry and emails the raw token via Brevo', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();
      const before = Date.now();

      const res = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: `  ${email.toUpperCase()} ` });

      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ message: GENERIC_MESSAGE });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, options] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.brevo.com/v3/smtp/email');
      expect(options.headers['api-key']).toBe('test-brevo-key');
      const body = JSON.parse(options.body);
      expect(body.to).toEqual([{ email }]);
      expect(body.sender.email).toBe('noreply@watertracker.dev');

      const rawToken = tokenFromEmail(fetchMock);
      const clientUrl = config.clientUrl.split(',')[0].trim();
      expect(body.htmlContent).toContain(`${clientUrl}/reset-password?token=${rawToken}`);

      const user = await prisma.user.findUnique({ where: { email } });
      expect(user.resetPasswordToken).toBe(sha256(rawToken));
      expect(user.resetPasswordToken).not.toBe(rawToken);
      const ttl = config.resetPasswordTtlMinutes * 60 * 1000;
      expect(user.resetPasswordExpires.getTime()).toBeGreaterThanOrEqual(before + ttl - 1000);
      expect(user.resetPasswordExpires.getTime()).toBeLessThanOrEqual(Date.now() + ttl + 1000);
    });

    it('does not send a second email within a minute (cooldown)', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();

      await request(app).post('/api/auth/forgot-password').send({ email });
      const first = await prisma.user.findUnique({ where: { email } });
      const res = await request(app).post('/api/auth/forgot-password').send({ email });
      const second = await prisma.user.findUnique({ where: { email } });

      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ message: GENERIC_MESSAGE });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(second.resetPasswordToken).toBe(first.resetPasswordToken);
    });

    it('issues a new token once the cooldown has passed', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();
      await request(app).post('/api/auth/forgot-password').send({ email });
      const first = await prisma.user.findUnique({ where: { email } });

      // pretend the first link was issued 2 minutes ago
      await prisma.user.update({
        where: { email },
        data: { resetPasswordIssuedAt: new Date(first.resetPasswordIssuedAt.getTime() - 2 * 60 * 1000) },
      });
      await request(app).post('/api/auth/forgot-password').send({ email });
      const second = await prisma.user.findUnique({ where: { email } });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(second.resetPasswordToken).not.toBe(first.resetPasswordToken);
    });

    it('returns the same 200 message when the email provider fails, logs safely, and keeps cooldown', async () => {
      const { email, password } = await signup();
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const fetchMock = mockBrevo({
        ok: false,
        status: 401,
        text: async () => `Key not found for ${email} ${password}`,
      });

      const res = await request(app).post('/api/auth/forgot-password').send({ email });
      const afterFail = await prisma.user.findUnique({ where: { email } });

      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ message: GENERIC_MESSAGE });
      expect(afterFail.resetPasswordToken).toBeTruthy();
      expect(afterFail.resetPasswordExpires).toBeTruthy();
      expect(afterFail.resetPasswordIssuedAt).toBeTruthy();

      expect(errSpy).toHaveBeenCalledTimes(1);
      const logged = errSpy.mock.calls[0].join(' ');
      expect(logged).not.toContain(email);
      expect(logged).not.toContain(password);
      expect(logged).not.toContain('reset-password?token=');
      expect(logged).not.toContain('Key not found');

      // Cooldown must still apply immediately after a mail failure
      const retryDuringCooldown = await request(app).post('/api/auth/forgot-password').send({ email });
      expect(retryDuringCooldown.statusCode).toBe(200);
      expect(retryDuringCooldown.body).toEqual({ message: GENERIC_MESSAGE });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Once cooldown has passed, a normal retry sends a new email
      fetchMock.mockResolvedValueOnce({ ok: true, status: 201, text: async () => '' });
      await prisma.user.update({
        where: { email },
        data: { resetPasswordIssuedAt: new Date(afterFail.resetPasswordIssuedAt.getTime() - 2 * 60 * 1000) },
      });
      const retryAfterCooldown = await request(app).post('/api/auth/forgot-password').send({ email });
      const afterRetry = await prisma.user.findUnique({ where: { email } });
      expect(retryAfterCooldown.statusCode).toBe(200);
      expect(retryAfterCooldown.body).toEqual({ message: GENERIC_MESSAGE });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(afterRetry.resetPasswordToken).not.toBe(afterFail.resetPasswordToken);
    });

    it('enforces cooldown atomically under concurrent forgot-password requests', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();

      const [r1, r2] = await Promise.all([
        request(app).post('/api/auth/forgot-password').send({ email }),
        request(app).post('/api/auth/forgot-password').send({ email }),
      ]);

      expect(r1.statusCode).toBe(200);
      expect(r2.statusCode).toBe(200);
      expect(r1.body).toEqual({ message: GENERIC_MESSAGE });
      expect(r2.body).toEqual({ message: GENERIC_MESSAGE });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const emailedToken = tokenFromEmail(fetchMock);
      const user = await prisma.user.findUnique({ where: { email } });
      expect(user.resetPasswordToken).toBe(sha256(emailedToken));
    });

    it('prints the link to the console in development when Brevo is not configured', async () => {
      const { email } = await signup();
      process.env.NODE_ENV = 'development';
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      const fetchSpy = jest.spyOn(global, 'fetch');

      const res = await request(app).post('/api/auth/forgot-password').send({ email });

      expect(res.statusCode).toBe(200);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith(expect.stringMatching(/reset-password\?token=[a-f0-9]{64}/));
    });

    it('warns in production when Brevo is not configured', async () => {
      const { email } = await signup();
      process.env.NODE_ENV = 'production';
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      const res = await request(app).post('/api/auth/forgot-password').send({ email });

      expect(res.statusCode).toBe(200);
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('email was not sent'));
    });

    it('returns 400 for a missing or invalid email', async () => {
      const missing = await request(app).post('/api/auth/forgot-password').send({});
      const invalid = await request(app).post('/api/auth/forgot-password').send({ email: 'nope' });
      expect(missing.statusCode).toBe(400);
      expect(invalid.statusCode).toBe(400);
    });
  });

  describe('POST /api/auth/reset-password', () => {
    it('sets the new password, makes the link single-use and ends existing sessions', async () => {
      const { email, password: oldPassword, token: oldSession } = await signup();
      const fetchMock = mockBrevo();
      await request(app).post('/api/auth/forgot-password').send({ email });
      const rawToken = tokenFromEmail(fetchMock);

      const res = await request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken, password: 'brandNewPass9' });

      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ message: 'Password has been changed' });

      const user = await prisma.user.findUnique({ where: { email } });
      expect(user.resetPasswordToken).toBeNull();
      expect(user.resetPasswordExpires).toBeNull();
      expect(user.resetPasswordIssuedAt).toBeInstanceOf(Date);
      expect(user.token).toBeNull();

      // old session no longer works
      const current = await request(app)
        .get('/api/users/current')
        .set('Authorization', `Bearer ${oldSession}`);
      expect(current.statusCode).toBe(401);

      // old password rejected, new one accepted
      const oldSignin = await request(app).post('/api/auth/signin').send({ email, password: oldPassword });
      expect(oldSignin.statusCode).toBe(401);
      const newSignin = await request(app).post('/api/auth/signin').send({ email, password: 'brandNewPass9' });
      expect(newSignin.statusCode).toBe(200);

      // the same link can't be used twice
      const reuse = await request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken, password: 'anotherPass99' });
      expect(reuse.statusCode).toBe(400);
      expect(reuse.body.message).toBe('Reset link is invalid or has expired');
    });

    it('allows only one concurrent reset-password request to consume the token', async () => {
      const { email, token: oldSession } = await signup();
      const fetchMock = mockBrevo();
      await request(app).post('/api/auth/forgot-password').send({ email });
      const rawToken = tokenFromEmail(fetchMock);

      const [r1, r2] = await Promise.all([
        request(app).post('/api/auth/reset-password').send({ token: rawToken, password: 'firstNewPass1' }),
        request(app).post('/api/auth/reset-password').send({ token: rawToken, password: 'secondNewPass2' }),
      ]);

      const statuses = [r1.statusCode, r2.statusCode].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 400]);

      const winningPassword = r1.statusCode === 200 ? 'firstNewPass1' : 'secondNewPass2';
      const losingPassword = r1.statusCode === 200 ? 'secondNewPass2' : 'firstNewPass1';

      const user = await prisma.user.findUnique({ where: { email } });
      expect(user.resetPasswordToken).toBeNull();
      expect(user.resetPasswordExpires).toBeNull();
      expect(user.resetPasswordIssuedAt).toBeInstanceOf(Date);
      expect(user.token).toBeNull();

      const oldCurrent = await request(app)
        .get('/api/users/current')
        .set('Authorization', `Bearer ${oldSession}`);
      expect(oldCurrent.statusCode).toBe(401);

      const winSignin = await request(app).post('/api/auth/signin').send({ email, password: winningPassword });
      const loseSignin = await request(app).post('/api/auth/signin').send({ email, password: losingPassword });
      expect(winSignin.statusCode).toBe(200);
      expect(loseSignin.statusCode).toBe(401);
    });

    it('leaves no partial changes if the database update fails', async () => {
      const { email, password: oldPassword, token: oldSession } = await signup();
      const fetchMock = mockBrevo();
      await request(app).post('/api/auth/forgot-password').send({ email });
      const rawToken = tokenFromEmail(fetchMock);
      const before = await prisma.user.findUnique({ where: { email } });

      jest.spyOn(prisma.user, 'updateMany').mockRejectedValueOnce(new Error('DB write failed'));

      const res = await request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken, password: 'brandNewPass9' });

      expect(res.statusCode).toBe(500);

      const after = await prisma.user.findUnique({ where: { email } });
      expect(after.password).toBe(before.password);
      expect(after.resetPasswordToken).toBe(before.resetPasswordToken);
      expect(after.resetPasswordExpires.getTime()).toBe(before.resetPasswordExpires.getTime());
      expect(after.token).toBe(oldSession);

      const oldSignin = await request(app).post('/api/auth/signin').send({ email, password: oldPassword });
      expect(oldSignin.statusCode).toBe(200);
    });

    it('preserves resetPasswordIssuedAt after reset and enforces 60s cooldown with controlled clock', async () => {
      const baseTime = new Date('2026-12-25T10:00:00.000Z').getTime();
      jest.useFakeTimers({
        doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'hrtime', 'performance', 'queueMicrotask'],
      });
      jest.setSystemTime(baseTime);

      const { email } = await signup();
      const fetchMock = mockBrevo();

      // t = 0s: first reset email issued
      await request(app).post('/api/auth/forgot-password').send({ email }).expect(200);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const rawToken1 = tokenFromEmail(fetchMock);
      const afterRequest = await prisma.user.findUnique({ where: { email } });
      expect(afterRequest.resetPasswordIssuedAt.getTime()).toBe(baseTime);

      // t = 10s: password reset succeeds; token & expiry cleared, issuedAt preserved
      jest.setSystemTime(baseTime + 10 * 1000);
      await request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken1, password: 'brandNewPass9' })
        .expect(200);

      const afterReset = await prisma.user.findUnique({ where: { email } });
      expect(afterReset.resetPasswordToken).toBeNull();
      expect(afterReset.resetPasswordExpires).toBeNull();
      expect(afterReset.token).toBeNull();
      expect(afterReset.resetPasswordIssuedAt.getTime()).toBe(baseTime);

      // t = 59s: still inside 60s cooldown -> no second email sent
      jest.setSystemTime(baseTime + 59 * 1000);
      const duringCooldown = await request(app).post('/api/auth/forgot-password').send({ email }).expect(200);
      expect(duringCooldown.body).toEqual({ message: GENERIC_MESSAGE });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const stillCooling = await prisma.user.findUnique({ where: { email } });
      expect(stillCooling.resetPasswordToken).toBeNull();
      expect(stillCooling.resetPasswordIssuedAt.getTime()).toBe(baseTime);

      // t = 60s: cooldown elapsed -> new link issued and emailed
      jest.setSystemTime(baseTime + 60 * 1000);
      const afterCooldown = await request(app).post('/api/auth/forgot-password').send({ email }).expect(200);
      expect(afterCooldown.body).toEqual({ message: GENERIC_MESSAGE });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const reissued = await prisma.user.findUnique({ where: { email } });
      expect(reissued.resetPasswordToken).toBeTruthy();
      expect(reissued.resetPasswordIssuedAt.getTime()).toBe(baseTime + 60 * 1000);
    });

    it('returns 400 for an expired link', async () => {
      const { email } = await signup();
      const fetchMock = mockBrevo();
      await request(app).post('/api/auth/forgot-password').send({ email });
      const rawToken = tokenFromEmail(fetchMock);
      await prisma.user.update({
        where: { email },
        data: { resetPasswordExpires: new Date(Date.now() - 1000) },
      });

      const res = await request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken, password: 'brandNewPass9' });

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toBe('Reset link is invalid or has expired');
    });

    it('returns 400 for an unknown token', async () => {
      const res = await request(app)
        .post('/api/auth/reset-password')
        .send({ token: crypto.randomBytes(32).toString('hex'), password: 'brandNewPass9' });

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toBe('Reset link is invalid or has expired');
    });

    it('returns 400 for an invalid body', async () => {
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
