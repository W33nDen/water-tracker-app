const Joi = require('joi');

const authSchema = Joi.object({
  email: Joi.string().trim().email().required(),
  password: Joi.string().min(8).max(64).required(),
});

const forgotPasswordSchema = Joi.object({
  email: Joi.string().trim().email().required(),
});

const resetPasswordSchema = Joi.object({
  token: Joi.string().trim().hex().length(64).required(),
  password: Joi.string().min(8).max(64).required(),
});

module.exports = {
  authSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
};
