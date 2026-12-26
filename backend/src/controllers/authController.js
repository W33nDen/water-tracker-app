const authService = require('../services/authService');
const { setAuthCookie, clearAuthCookie } = require('../helpers/authCookie');

/**
 * Handles user registration.
 */
const signup = async (req, res) => {
  const { email, password } = req.body;
  const result = await authService.register(email, password);

  setAuthCookie(res, result.token);

  res.status(201).json(result);
};

/**
 * Handles user login.
 */
const signin = async (req, res) => {
  const { email, password } = req.body;
  const result = await authService.login(email, password);

  setAuthCookie(res, result.token);

  res.status(200).json(result);
};

/**
 * Handles user logout.
 */
const logout = async (req, res) => {
  await authService.logout(req.userId);
  clearAuthCookie(res);
  res.status(204).send();
};

/**
 * Sends a password reset link (issues #30, #44). Always the same response:
 * whether or not the email exists, during the cooldown, or if the email fails.
 */
const forgotPassword = async (req, res) => {
  await authService.requestPasswordReset(req.body.email);
  res.status(200).json({
    message: 'If an account with this email exists, we have sent a password reset link',
  });
};

/**
 * Sets a new password from the reset link (issue #30).
 */
const resetPassword = async (req, res) => {
  const { token, password } = req.body;
  await authService.resetPassword(token, password);
  clearAuthCookie(res);
  res.status(200).json({ message: 'Password has been changed' });
};

module.exports = {
  signup,
  signin,
  logout,
  forgotPassword,
  resetPassword,
};
