const request = require('supertest');
const app = require('../src/app');

describe('API Documentation routes (Swagger / OpenAPI)', () => {
  test('GET /api/docs/ returns 200 and Swagger UI HTML', async () => {
    const res = await request(app).get('/api/docs/');

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('swagger-ui');
  });

  test('GET /api-docs returns 302 redirect to /api/docs', async () => {
    const res = await request(app).get('/api-docs');

    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/api/docs');
  });

  test('GET /api/docs.json returns OpenAPI 3.x spec with all 13 endpoints and expected responses', async () => {
    const res = await request(app).get('/api/docs.json');

    expect(res.statusCode).toBe(200);
    expect(res.body.openapi).toMatch(/^3\./);

    const expectedEndpoints = [
      ['get', '/api/health', ['200']],
      ['post', '/api/auth/signup', ['201', '400', '409']],
      ['post', '/api/auth/signin', ['200', '400', '401']],
      ['post', '/api/auth/logout', ['204', '401']],
      ['get', '/api/users/current', ['200', '401']],
      ['patch', '/api/users/avatar', ['200', '400', '401', '502']],
      ['patch', '/api/users/edit', ['200', '400', '401', '409']],
      ['patch', '/api/users/water-rate', ['200', '400', '401']],
      ['get', '/api/water/today', ['200', '401']],
      ['get', '/api/water/month', ['200', '400', '401']],
      ['post', '/api/water', ['201', '400', '401']],
      ['put', '/api/water/{id}', ['200', '400', '401', '404']],
      ['delete', '/api/water/{id}', ['204', '401', '404']],
    ];

    for (const [method, path, statuses] of expectedEndpoints) {
      const pathItem = res.body.paths[path];
      expect(pathItem).toBeDefined();
      const op = pathItem[method];
      expect(op).toBeDefined();
      for (const status of statuses) {
        expect(op.responses).toHaveProperty(status);
      }
    }
  });
});
