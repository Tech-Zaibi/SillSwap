import request from 'supertest';
import { createApp } from '../app.js';
import { MockAIAdapter } from '../services/ai/MockAIAdapter.js';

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
            status: 'Open',
          }],
        };
      }
      return { rows: [] };
    },
  };
}

function createTestApp(pool = createTestPool()) {
  return createApp({ pool, aiAdapter: new MockAIAdapter() }).app;
}

describe('Active SkillSwap API integration', () => {
  it('reports database readiness and the selected AI adapter', async () => {
    const response = await request(createTestApp()).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ ok: true, database: 'postgresql', aiProvider: 'mock' });
  });

  it('returns project tracks and listings to signed-out learners', async () => {
    const app = createTestApp();
    const [projects, listings] = await Promise.all([
      request(app).get('/api/projects'),
      request(app).get('/api/listings'),
    ]);

    expect(projects.status).toBe(200);
    expect(projects.body.projects).toEqual([]);
    expect(listings.status).toBe(200);
    expect(listings.body.listings).toEqual([]);
  });

  it('validates and stores a contact query in the active API', async () => {
    const app = createTestApp();
    const accepted = await request(app).post('/api/queries').send({
      name: 'Student',
      email: 'student@example.edu',
      message: 'Please help me verify my project submission workflow.',
    });
    const rejected = await request(app).post('/api/queries').send({
      name: '',
      email: 'not-an-email',
      message: 'short',
    });

    expect(accepted.status).toBe(201);
    expect(accepted.body.query).toMatchObject({ name: 'Student', status: 'Open' });
    expect(rejected.status).toBe(400);
    expect(rejected.body.code).toBe('ValidationError');
  });

  it('protects authenticated endpoints and returns structured API 404s', async () => {
    const app = createTestApp();
    const unauthorized = await request(app).get('/api/contracts/mine');
    const notFound = await request(app).get('/api/no-such-route');

    expect(unauthorized.status).toBe(401);
    expect(notFound.status).toBe(404);
    expect(notFound.body.code).toBe('NotFoundError');
  });
});
