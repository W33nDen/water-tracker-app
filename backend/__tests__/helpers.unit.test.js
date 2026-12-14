const jwt = require('jsonwebtoken');
const { errorHandler } = require('../src/middlewares/errorMiddleware');
const HttpError = require('../src/helpers/HttpError');
const { setAuthCookie, clearAuthCookie } = require('../src/helpers/authCookie');

describe('HttpError helper', () => {
  test('creates Error with status and custom or default message', () => {
    const custom = HttpError(404, 'Not found custom');
    expect(custom).toBeInstanceOf(Error);
    expect(custom.status).toBe(404);
    expect(custom.message).toBe('Not found custom');

    const fallback = HttpError(401);
    expect(fallback.status).toBe(401);
    expect(fallback.message).toBe('Not authorized');
  });
});

describe('errorMiddleware unit tests', () => {
  const createRes = () => {
    const res = { statusCode: 200, status: jest.fn(), json: jest.fn() };
    res.status.mockReturnValue(res);
    return res;
  };

  test('maps Prisma P2002 to 409 Email in use', () => {
    const res = createRes();
    errorHandler({ code: 'P2002', message: 'Unique constraint' }, {}, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Email in use' })
    );
  });

  test('maps entity.parse.failed to 400 Invalid JSON body', () => {
    const res = createRes();
    errorHandler({ type: 'entity.parse.failed', message: 'Bad JSON' }, {}, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Invalid JSON body' })
    );
  });

  test('hides 500 details and stack in production', () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = createRes();
      errorHandler(new Error('DB secret detail'), {}, res, jest.fn());
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        message: 'Server error',
        stack: null,
      });
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});

describe('authCookie helper', () => {
  test('sets cookie with maxAge when token has exp and without maxAge otherwise', () => {
    const res = { cookie: jest.fn(), clearCookie: jest.fn() };
    const tokenWithExp = jwt.sign({ id: 'u1' }, 'secret', { expiresIn: '1h' });
    setAuthCookie(res, tokenWithExp);
    expect(res.cookie).toHaveBeenCalledWith(
      'token',
      tokenWithExp,
      expect.objectContaining({ httpOnly: true, path: '/', maxAge: expect.any(Number) })
    );

    const tokenNoExp = jwt.sign({ id: 'u1' }, 'secret');
    setAuthCookie(res, tokenNoExp);
    expect(res.cookie).toHaveBeenCalledTimes(2);

    clearAuthCookie(res);
    expect(res.clearCookie).toHaveBeenCalledWith(
      'token',
      expect.objectContaining({ httpOnly: true, path: '/' })
    );
  });
});

describe('cloudinary helper (mocked)', () => {
  afterEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  test('rejects with 500 when Cloudinary credentials are missing', async () => {
    jest.doMock('../src/config', () => ({
      cloudinary: { cloudName: '', apiKey: '', apiSecret: '' },
    }));
    const { uploadAvatar } = require('../src/helpers/cloudinary');
    await expect(uploadAvatar(Buffer.from('img'), 'user-1')).rejects.toMatchObject({
      status: 500,
      message: 'Avatar storage is not configured',
    });
  });

  test('resolves secure_url on success and rejects 502 on upload error', async () => {
    const mockEnd = jest.fn();
    let uploadCallback;

    jest.doMock('../src/config', () => ({
      cloudinary: { cloudName: 'demo', apiKey: 'key', apiSecret: 'sec' },
    }));
    jest.doMock('cloudinary', () => ({
      v2: {
        config: jest.fn(),
        uploader: {
          upload_stream: jest.fn((_opts, cb) => {
            uploadCallback = cb;
            return { end: mockEnd };
          }),
        },
      },
    }));

    const { uploadAvatar } = require('../src/helpers/cloudinary');

    const okPromise = uploadAvatar(Buffer.from('ok'), 'user-1');
    expect(mockEnd).toHaveBeenCalled();
    uploadCallback(null, { secure_url: 'https://cdn.example/avatar.png' });
    await expect(okPromise).resolves.toBe('https://cdn.example/avatar.png');

    const errPromise = uploadAvatar(Buffer.from('bad'), 'user-1');
    uploadCallback(new Error('network fail'));
    await expect(errPromise).rejects.toMatchObject({
      status: 502,
      message: 'Avatar upload failed',
    });
  });
});
