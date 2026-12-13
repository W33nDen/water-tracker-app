const express = require('express');
const swaggerUi = require('swagger-ui-express');
const openapiSpec = require('./openapi');

const docsRouter = express.Router();

// Raw OpenAPI 3.0.3 specification JSON
docsRouter.get('/api/docs.json', (req, res) => {
  res.status(200).json(openapiSpec);
});

// Legacy redirect from /api-docs (TECH.md) to /api/docs
docsRouter.get('/api-docs', (req, res) => {
  res.redirect(302, '/api/docs');
});

// Swagger UI at /api/docs
docsRouter.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec));

module.exports = docsRouter;
