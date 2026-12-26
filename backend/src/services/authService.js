const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const config = require('../config');
const HttpError = require('../helpers/HttpError');
const { publicUserSelect } = require('../helpers/userSelect');
const sendEmail = require('../helpers/sendEmail');

/** A new reset email is not sent if the previous one went out less than this long ago. */
const RESET_EMAIL_COOLDOWN_MS = 60 * 1000;

const hashResetToken = (rawToken) => crypto.createHash('sha256').update(rawToken).digest('hex');

/**
 * Registers a new user.
 *
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ token: string, user: object }>}
 */
const register = async (email, password) => {
  const normalizedEmail = email.trim().toLowerCase();

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (existingUser) {
    throw HttpError(409, 'Email in use');
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const newUser = await prisma.user.create({
    data: {
      email: normalizedEmail,
      password: hashedPassword,
    },
    select: {
      id: true,
      ...publicUserSelect,
    },
  });

  const token = jwt.sign({ id: newUser.id }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });

  // Persist session token in database for single-session tracking
  await prisma.user.update({
    where: { id: newUser.id },
    data: { token },
  });

  const { id: _id, ...publicUser } = newUser;

  return {
    token,
    user: publicUser,
  };
};

/**
 * Authenticates an existing user.
 *
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ token: string, user: object }>}
 */
const login = async (email, password) => {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (!user) {
    throw HttpError(401, 'Email or password is wrong');
  }

  const isPasswordValid = await bcrypt.compare(password, user.password);
  if (!isPasswordValid) {
    throw HttpError(401, 'Email or password is wrong');
  }

  const token = jwt.sign({ id: user.id }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });

  // Update session token in database, invalidating previous session
  await prisma.user.update({
    where: { id: user.id },
    data: { token },
  });

  return {
    token,
    user: {
      email: user.email,
      name: user.name,
      gender: user.gender,
      dailyNorma: user.dailyNorma,
      avatarUrl: user.avatarUrl,
    },
  };
};

/**
 * Logs out user by clearing the session token in the database.
 *
 * @param {string} userId
 * @returns {Promise<void>}
 */
const logout = async (userId) => {
  await prisma.user.update({
    where: { id: userId },
    data: { token: null },
  });
};

/** Builds the reset email for a raw token. */
const buildResetEmail = (to, rawToken) => {
  const clientUrl = config.clientUrl.split(',')[0].trim().replace(/\/+$/, '');
  const link = `${clientUrl}/reset-password?token=${rawToken}`;
  const minutes = config.resetPasswordTtlMinutes;
  return {
    to,
    subject: 'Reset your password — Tracker of water',
    text: `To set a new password, open this link (valid for ${minutes} minutes):\n${link}\n\nIf you didn't ask for this, just ignore this email.`,
    html: `<div style="font-family:Roboto,Arial,sans-serif;color:#2F2F2F;line-height:1.5">
  <h2 style="color:#407BFF;margin:0 0 16px">Tracker of water</h2>
  <p>Someone asked to reset the password for this account.</p>
  <p><a href="${link}" style="display:inline-block;padding:10px 30px;background:#407BFF;color:#fff;border-radius:10px;text-decoration:none;font-weight:500">Set a new password</a></p>
  <p style="font-size:14px">The link is valid for ${minutes} minutes. If you didn't ask for this, just ignore this email.</p>
</div>`,
  };
};

/**
 * Sends the reset email; on failure only logs and cancels the link (issue #44).
 * Never throws, so the caller's response doesn't depend on the mail provider.
 */
const deliverResetEmail = async (userId, email, rawToken, tokenHash) => {
  try {
    await sendEmail(buildResetEmail(email, rawToken));
  } catch (error) {
    console.error('[requestPasswordReset] email failed:', error.message);
    // The link never reached the user: cancel it. The cooldown stays, so a
    // broken provider isn't hammered; the user can try again in a minute.
    await prisma.user
      .updateMany({
        where: { id: userId, resetPasswordToken: tokenHash },
        data: { resetPasswordToken: null, resetPasswordExpires: null },
      })
      .catch((dbError) => console.error('[requestPasswordReset] cleanup failed:', dbError.message));
  }
};

/**
 * Starts the "Forgot your password?" flow (issues #30, #44).
 *
 * The caller always gets the same result: unknown email, cooldown and a failing
 * mail provider look exactly like a successful request. The email is sent in the
 * background, so the response time doesn't reveal whether the account exists.
 *
 * Cooldown: one email per RESET_EMAIL_COOLDOWN_MS per user. The check and the
 * write are a single conditional UPDATE, so parallel requests send one email.
 * A new link replaces (and so cancels) the previous one.
 * Only a SHA-256 hash of the token is stored; the raw token goes in the email link.
 *
 * @param {string} email
 * @returns {Promise<void>}
 */
const requestPasswordReset = async (email) => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, email: true },
  });
  if (!user) return;

  const now = new Date();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashResetToken(rawToken);

  const { count } = await prisma.user.updateMany({
    where: {
      id: user.id,
      OR: [
        { resetPasswordSentAt: null },
        { resetPasswordSentAt: { lte: new Date(now.getTime() - RESET_EMAIL_COOLDOWN_MS) } },
      ],
    },
    data: {
      resetPasswordToken: tokenHash,
      resetPasswordExpires: new Date(now.getTime() + config.resetPasswordTtlMinutes * 60 * 1000),
      resetPasswordSentAt: now,
    },
  });
  if (count === 0) return; // an email went out less than a minute ago

  // Not awaited on purpose (see above); deliverResetEmail never rejects.
  void deliverResetEmail(user.id, user.email, rawToken, tokenHash);
};

/**
 * Sets a new password using the token from the reset email (issues #30, #44).
 *
 * Single-use: the token is checked and cleared in one conditional UPDATE, so
 * even parallel requests with the same link succeed exactly once.
 * All active sessions are ended.
 *
 * @param {string} rawToken
 * @param {string} password
 * @returns {Promise<void>}
 */
const resetPassword = async (rawToken, password) => {
  const passwordHash = await bcrypt.hash(password, 10);

  const { count } = await prisma.user.updateMany({
    where: {
      resetPasswordToken: hashResetToken(rawToken),
      resetPasswordExpires: { gt: new Date() },
    },
    data: {
      password: passwordHash,
      resetPasswordToken: null,
      resetPasswordExpires: null,
      token: null,
    },
  });

  if (count === 0) {
    throw HttpError(400, 'Reset link is invalid or has expired');
  }
};

module.exports = {
  register,
  login,
  logout,
  requestPasswordReset,
  resetPassword,
};
