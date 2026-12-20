import request from 'supertest';
import { createApp } from '../../server/app.js';
import { MockAIAdapter } from '../../server/services/ai/MockAIAdapter.js';

function createTestPool() {
  return {
    async query(sql, params = []) {
      if (sql.includes('INSERT INTO contact_queries')) {
        return {
          rows: [{
            id: 'query-1',
            name: params[0],
            email: params[1],
            subject: params[2],
            message: params[3],
          }],
        };
      }
      return { rows: [] };
    },
  };
}

describe('SkillSwap API', () => {
  it('reports health and the active AI provider', async () => {
    const pool = createTestPool();
    const { app } = createApp({ pool, aiAdapter: new MockAIAdapter() });

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    expect(response.body.database).toBe('postgresql');
    expect(response.body.aiProvider).toBe('mock');
  });

  it('reports unavailable when PostgreSQL cannot answer the readiness check', async () => {
    const pool = { async query() { throw new Error('database connection refused'); } };
    const { app } = createApp({ pool, aiAdapter: new MockAIAdapter() });

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ ok: false, database: 'unavailable' });
  });

  it('returns a structured 404 for unknown API routes', async () => {
    const { app } = createApp({ pool: createTestPool(), aiAdapter: new MockAIAdapter() });

    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NotFoundError');
  });

  it('accepts and stores a valid contact query', async () => {
    const { app } = createApp({ pool: createTestPool(), aiAdapter: new MockAIAdapter() });

    const response = await request(app).post('/api/queries').send({
      name: 'Saad Ali',
      email: '02-131232-078@student.bahria.edu.pk',
      subject: 'Project question',
      message: 'How do I run the SkillSwap project locally?',
    });

    expect(response.status).toBe(201);
    expect(response.body.query).toMatchObject({
      name: 'Saad Ali',
      email: '02-131232-078@student.bahria.edu.pk',
    });
  });

  it('rejects invalid contact query fields at the API boundary', async () => {
    const { app } = createApp({ pool: createTestPool(), aiAdapter: new MockAIAdapter() });

    const response = await request(app).post('/api/queries').send({ name: '', email: 'not-an-email', message: 'short' });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('ValidationError');
    expect(response.body.fields).toMatchObject({ name: expect.any(String), email: expect.any(String), problem: expect.any(String) });
  });

  it('returns a client error for malformed JSON instead of an internal server error', async () => {
    const { app } = createApp({ pool: createTestPool(), aiAdapter: new MockAIAdapter() });

    const response = await request(app)
      .post('/api/queries')
      .set('Content-Type', 'application/json')
      .send('{');

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('ValidationError');
  });

  it('rate limits repeated login attempts', async () => {
    const { app } = createApp({ pool: createTestPool(), aiAdapter: new MockAIAdapter() });
    const responses = await Promise.all(Array.from({ length: 11 }, () => (
      request(app).post('/api/auth/login').send({ email: 'unknown@student.bahria.edu.pk', password: 'wrong-password' })
    )));

    expect(responses.slice(0, 10).every((response) => response.status === 401)).toBe(true);
    expect(responses[10].status).toBe(429);
    expect(responses[10].body.code).toBe('RateLimitError');
  });
});
