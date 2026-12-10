import { loginAs, logout } from '../services/authService.js';
import { listNotifications } from '../services/notificationService.js';
import {
  getOpenQueryCount,
  listQueries,
  markQueryResolved,
  reopenQuery,
  submitQuery,
} from '../services/queryService.js';
import { startTestApiServer } from './testApiServer.js';

const validQuery = {
  name: 'Guest User',
  email: 'guest@example.com',
  problem: 'I need help signing into my account.',
};

let api;

beforeEach(async () => {
  logout();
  api = await startTestApiServer();
});

afterEach(async () => {
  logout();
  await api?.close();
});

describe('query service', () => {
  it('submits a valid guest query', async () => {
    const query = await submitQuery(validQuery);

    expect(query).toMatchObject({
      ...validQuery,
      userId: null,
      status: 'Open',
      resolvedAt: null,
    });
    expect(query.id).toMatch(/^q_/);
    expect(query.createdAt).toBeTruthy();
  });

  it('rejects an empty name', async () => {
    await expect(submitQuery({ ...validQuery, name: '' }))
      .rejects.toMatchObject({ fields: { name: expect.any(String) } });
  });

  it('rejects an invalid email', async () => {
    await expect(submitQuery({ ...validQuery, email: 'not-an-email' }))
      .rejects.toMatchObject({ fields: { email: expect.any(String) } });
  });

  it('rejects a problem shorter than 10 characters', async () => {
    await expect(submitQuery({ ...validQuery, problem: 'Too short' }))
      .rejects.toMatchObject({ fields: { problem: expect.any(String) } });
  });

  it('rejects a problem longer than 1000 characters', async () => {
    await expect(submitQuery({ ...validQuery, problem: 'x'.repeat(1001) }))
      .rejects.toMatchObject({ fields: { problem: expect.any(String) } });
  });

  it('blocks non-admins from listing and resolving queries', async () => {
    const query = await submitQuery(validQuery);
    await loginAs('u_ali');

    await expect(listQueries()).rejects.toMatchObject({ name: 'UnauthorizedError' });
    await expect(markQueryResolved(query.id)).rejects.toMatchObject({ name: 'UnauthorizedError' });
  });

  it('lets admins list, resolve, and reopen queries', async () => {
    const submitted = await submitQuery(validQuery);
    await loginAs('u_admin');

    expect(await listQueries()).toEqual([submitted]);
    const resolved = await markQueryResolved(submitted.id);
    expect(resolved.status).toBe('Resolved');
    expect(resolved.resolvedAt).toBeTruthy();
    expect(await getOpenQueryCount()).toBe(0);

    const reopened = await reopenQuery(submitted.id);
    expect(reopened.status).toBe('Open');
    expect(reopened.resolvedAt).toBeNull();
    expect(await getOpenQueryCount()).toBe(1);
  });

  it('notifies every admin when a query is submitted', async () => {
    const query = await submitQuery(validQuery);
    await loginAs('u_admin');
    const notifications = await listNotifications('u_admin');

    expect(notifications[0]).toMatchObject({
      text: `New query from ${query.name}`,
      link: '/admin?tab=queries',
    });
  });
});
