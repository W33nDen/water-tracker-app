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

/**
 * Starts the "Forgot your password?" flow (issue #30).
 * Always resolves the same way, whether the email exists or not, so the
 * endpoint can't be used to find out which emails are registered.
 * Only a SHA-256 hash of the token is stored; the raw token goes in the email link.
 *
 * @param {string} email
 * @returns {Promise<void>}
 */
const requestPasswordReset = async (email) => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (!user) return;

  const ttlMs = config.resetPasswordTtlMinutes * 60 * 1000;
  const now = Date.now();

  // Anti-spam: skip if the previous link was issued less than a minute ago
  if (user.resetPasswordExpires) {
    const issuedAt = user.resetPasswordExpires.getTime() - ttlMs;
    if (now - issuedAt < RESET_EMAIL_COOLDOWN_MS) return;
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  await prisma.user.update({
    where: { id: user.id },
    data: {
      resetPasswordToken: hashResetToken(rawToken),
      resetPasswordExpires: new Date(now + ttlMs),
    },
  });

  const clientUrl = config.clientUrl.split(',')[0].trim().replace(/\/+$/, '');
  const link = `${clientUrl}/reset-password?token=${rawToken}`;
  const minutes = config.resetPasswordTtlMinutes;

  try {
    await sendEmail({
      to: user.email,
      subject: 'Reset your password — Tracker of water',
      text: `To set a new password, open this link (valid for ${minutes} minutes):\n${link}\n\nIf you didn't ask for this, just ignore this email.`,
      html: `<div style="font-family:Roboto,Arial,sans-serif;color:#2F2F2F;line-height:1.5">
  <h2 style="color:#407BFF;margin:0 0 16px">Tracker of water</h2>
  <p>Someone asked to reset the password for this account.</p>
  <p><a href="${link}" style="display:inline-block;padding:10px 30px;background:#407BFF;color:#fff;border-radius:10px;text-decoration:none;font-weight:500">Set a new password</a></p>
  <p style="font-size:14px">The link is valid for ${minutes} minutes. If you didn't ask for this, just ignore this email.</p>
</div>`,
    });
  } catch (error) {
    console.error('[requestPasswordReset] email failed:', error.message);
    throw HttpError(500, 'Failed to send the reset email. Please try again later.');
  }
};

/**
 * Sets a new password using the token from the reset email (issue #30).
 * The token is single-use; all active sessions are ended.
 *
 * @param {string} rawToken
 * @param {string} password
 * @returns {Promise<void>}
 */
const resetPassword = async (rawToken, password) => {
  const user = await prisma.user.findUnique({
    where: { resetPasswordToken: hashResetToken(rawToken) },
  });

  if (!user || !user.resetPasswordExpires || user.resetPasswordExpires.getTime() < Date.now()) {
    throw HttpError(400, 'Reset link is invalid or has expired');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: await bcrypt.hash(password, 10),
      resetPasswordToken: null,
      resetPasswordExpires: null,
      token: null,
    },
  });
};

module.exports = {
  register,
  login,
  logout,
  requestPasswordReset,
  resetPassword,
};
