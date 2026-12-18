const express = require('express');
const validateBody = require('../middlewares/validateBody');
const authenticate = require('../middlewares/authenticate');
const {
  authSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} = require('../schemas/authSchemas');
const authController = require('../controllers/authController');

const router = express.Router();

/**
 * @route POST /api/auth/signup
 * @desc Register a new user
 * @access Public
 * @body { email, password }
 * @responses
 *   201 - Created { token, user }
 *   400 - Validation error
 *   409 - Email in use
 */
router.post('/signup', validateBody(authSchema), authController.signup);

/**
 * @route POST /api/auth/signin
 * @desc Log in an existing user
 * @access Public
 * @body { email, password }
 * @responses
 *   200 - OK { token, user }
 *   400 - Validation error
 *   401 - Unauthorized (wrong email or password)
 */
router.post('/signin', validateBody(authSchema), authController.signin);

/**
 * @route POST /api/auth/logout
 * @desc Log out current user
 * @access Private
 * @responses
 *   204 - No Content
 *   401 - Unauthorized
 */
router.post('/logout', authenticate, authController.logout);

/**
 * @route POST /api/auth/forgot-password
 * @desc Email a password reset link (issue #30)
 * @access Public
 * @body { email }
 * @responses
 *   200 - OK { message } (same response whether or not the email is registered)
 *   400 - Validation error
 *   500 - The email could not be sent
 */
router.post('/forgot-password', validateBody(forgotPasswordSchema), authController.forgotPassword);

/**
 * @route POST /api/auth/reset-password
 * @desc Set a new password using the token from the email (issue #30)
 * @access Public
 * @body { token, password }
 * @responses
 *   200 - OK { message }
 *   400 - Validation error, or the link is invalid/expired
 */
router.post('/reset-password', validateBody(resetPasswordSchema), authController.resetPassword);

module.exports = router;
