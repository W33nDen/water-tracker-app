const HttpError = require('../helpers/HttpError');

/**
 * Middleware factory for validating request query parameters against a Joi schema.
 *
 * @param {import('joi').ObjectSchema} schema - Joi schema to validate against
 * @returns {import('express').RequestHandler}
 */
const validateQuery = (schema) => (req, res, next) => {
  const { error, value } = schema.validate(req.query ?? {}, {
    abortEarly: true,
    stripUnknown: true,
  });

  if (error) {
    return next(HttpError(400, error.message));
  }

  req.query = value;
  next();
};

module.exports = validateQuery;
