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
  const ttlMs = config.resetPasswordTtlMinutes * 60 * 1000;
  const now = new Date();
  const cooldownCutoff = new Date(now.getTime() - RESET_EMAIL_COOLDOWN_MS);
  const newExpires = new Date(now.getTime() + ttlMs);
  const rawToken = crypto.randomBytes(32).toString('hex');

  // Atomically check existence + cooldown (using resetPasswordIssuedAt so that
  // completing a reset does not bypass the cooldown) and persist the new hashed
  // token, expiry, and issue timestamp.
  const updated = await prisma.user.updateMany({
    where: {
      email: normalizedEmail,
      OR: [
        { resetPasswordIssuedAt: null },
        { resetPasswordIssuedAt: { lte: cooldownCutoff } },
      ],
    },
    data: {
      resetPasswordToken: hashResetToken(rawToken),
      resetPasswordExpires: newExpires,
      resetPasswordIssuedAt: now,
    },
  });

  if (updated.count === 0) return;

  const clientUrl = config.clientUrl.split(',')[0].trim().replace(/\/+$/, '');
  const link = `${clientUrl}/reset-password?token=${rawToken}`;
  const minutes = config.resetPasswordTtlMinutes;

  try {
    await sendEmail({
      to: normalizedEmail,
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
    // Log only a safe summary without tokens, links, emails, or passwords.
    // Do not throw and do not clear cooldown state so forgot-password always
    // returns the same 200 response and respects the cooldown on provider failure.
    const statusMatch = String(error?.message || '').match(/\b([45]\d{2})\b/);
    const safeReason = statusMatch
      ? `provider status ${statusMatch[1]}`
      : error?.name || 'Error';
    console.error(`[requestPasswordReset] failed to send reset email (${safeReason})`);
  }
};

/**
 * Sets a new password using the token from the reset email (issue #30).
 * Token validation, consumption, password change and session invalidation
 * happen in a single atomic UPDATE so a link can only be used once even
 * under concurrent requests and never leaves partial state on DB error.
 *
 * @param {string} rawToken
 * @param {string} password
 * @returns {Promise<void>}
 */
const resetPassword = async (rawToken, password) => {
  const tokenHash = hashResetToken(rawToken);
  const hashedPassword = await bcrypt.hash(password, 10);

  const result = await prisma.user.updateMany({
    where: {
      resetPasswordToken: tokenHash,
      resetPasswordExpires: {
        gt: new Date(),
      },
    },
    data: {
      password: hashedPassword,
      resetPasswordToken: null,
      resetPasswordExpires: null,
      token: null,
    },
  });

  if (result.count === 0) {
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
