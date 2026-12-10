// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../app.js';

let app;
let db;
let hub;
let uploadsDir;

beforeEach(async () => {
  uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillswap-api-uploads-'));
  ({ app, db, hub } = await createApp({ sqlitePath: ':memory:', uploadsDir }));
});

afterEach(async () => {
  hub.closeAll();
  await db.close();
  fs.rmSync(uploadsDir, { recursive: true, force: true });
});

async function registerVerifiedStudent(name, email, extra = {}) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password: 'password123', skills: ['React'], university: 'NUST', ...extra });
  expect(res.status).toBe(201);
  expect(res.body.user.emailVerified).toBe(false);
  expect(res.body.user.available).toBe(0);

  const verifyRes = await request(app)
    .post('/api/auth/verify-email')
    .set('Authorization', `Bearer ${res.body.token}`)
    .send({ code: res.body.devVerificationCode });
  expect(verifyRes.status).toBe(200);
  expect(verifyRes.body.user.emailVerified).toBe(true);
  expect(verifyRes.body.user.available).toBe(10);

  return { token: res.body.token, user: verifyRes.body.user };
}

describe('SkillSwap backend API', () => {
  it('stores contact queries, restricts administration, and notifies admins', async () => {
    const submitted = await request(app)
      .post('/api/queries')
      .send({ name: 'Guest User', email: 'guest@example.com', problem: 'I need help signing in.' });
    expect(submitted.status).toBe(201);
    expect(submitted.body.query).toMatchObject({
      name: 'Guest User',
      email: 'guest@example.com',
      status: 'Open',
      userId: null,
    });

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@skillswap.com', password: 'admin123' });
    const adminToken = adminLogin.body.token;
    const notifications = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(notifications.body.notifications[0]).toMatchObject({
      text: 'New query from Guest User',
      link: '/admin?tab=queries',
    });

    const listed = await request(app)
      .get('/api/admin/queries')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listed.status).toBe(200);
    expect(listed.body.queries[0].id).toBe(submitted.body.query.id);

    const member = await registerVerifiedStudent('Query Member', 'query.member@mit.edu');
    const forbidden = await request(app)
      .get('/api/admin/queries')
      .set('Authorization', `Bearer ${member.token}`);
    expect(forbidden.status).toBe(403);

    const resolved = await request(app)
      .patch(`/api/admin/queries/${submitted.body.query.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'Resolved' });
    expect(resolved.body.query.status).toBe('Resolved');
    expect(resolved.body.query.resolvedAt).toBeTruthy();

    const reopened = await request(app)
      .patch(`/api/admin/queries/${submitted.body.query.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'Open' });
    expect(reopened.body.query.status).toBe('Open');
    expect(reopened.body.query.resolvedAt).toBeNull();
  });

  it('returns health status and enforces student-only email + verification', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.studentOnly).toBe(true);

    const nonStudent = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Public User', email: 'user@gmail.com', password: 'password123' });
    expect(nonStudent.status).toBe(400);
    expect(nonStudent.body.fields?.email).toBeTruthy();

    const unverified = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Unverified Student', email: 'new.student@mit.edu', password: 'password123' });
    expect(unverified.status).toBe(201);

    const future = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const blockedPost = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${unverified.body.token}`)
      .send({
        title: 'Should be blocked until verified',
        description: 'Unverified students should not be able to post tasks.',
        category: 'Programming',
        deliverables: 'Source code',
        reward: 3,
        deadline: future,
      });
    expect(blockedPost.status).toBe(403);
  });

  it('enforces authentication, suspension, and admin RBAC', async () => {
    const unauth = await request(app).get('/api/wallet/transactions');
    expect(unauth.status).toBe(401);

    const ali = await registerVerifiedStudent('Ali API', 'ali.api@nust.edu.pk');
    expect(ali.user.available).toBe(10);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ali.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('ali.api@nust.edu.pk');
    expect(meRes.body.user.passwordHash).toBeUndefined();

    const forbiddenAdmin = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${ali.token}`);
    expect(forbiddenAdmin.status).toBe(403);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@skillswap.com', password: 'admin123' });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.token;

    const suspendRes = await request(app)
      .patch(`/api/admin/users/${ali.user.id}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ suspended: true });
    expect(suspendRes.status).toBe(200);

    const suspendedMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ali.token}`);
    expect(suspendedMe.status).toBe(401);

    const suspendedLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ali.api@nust.edu.pk', password: 'password123' });
    expect(suspendedLogin.status).toBe(401);
  });

  it('handles edit, withdraw, chat, file hardening, download auth, approval, and avatar upload', async () => {
    const requester = await registerVerifiedStudent('Req One', 'req@lums.edu.pk');
    const provider = await registerVerifiedStudent('Prov Two', 'prov@stanford.edu');
    const outsider = await registerVerifiedStudent('Out Three', 'out@ox.ac.uk');

    // Avatar disk upload
    const avatarRes = await request(app)
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${requester.token}`)
      .attach('avatar', Buffer.from('fake-png-bytes'), { filename: 'me.png', contentType: 'image/png' });
    expect(avatarRes.status).toBe(200);
    expect(avatarRes.body.user.avatar).toMatch(/^\/api\/files\/avatars\//);

    const avatarFetch = await request(app).get(avatarRes.body.user.avatar);
    expect(avatarFetch.status).toBe(200);

    const future = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const createRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${requester.token}`)
      .send({
        title: 'Build REST API endpoints',
        description: 'Implement authenticated REST endpoints with SQLite/Postgres.',
        category: 'Web development',
        deliverables: 'Source code and documentation',
        reward: 6,
        deadline: future,
      });
    expect(createRes.status).toBe(201);
    const taskId = createRes.body.task.id;

    // Edit open task
    const editRes = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set('Authorization', `Bearer ${requester.token}`)
      .send({
        title: 'Build Express REST API endpoints',
        description: 'Implement authenticated REST endpoints with SQLite/Postgres and tests.',
        category: 'Web development',
        deliverables: 'Source code and documentation',
        reward: 6,
        deadline: future,
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.task.title).toBe('Build Express REST API endpoints');

    // Apply & withdraw
    await request(app)
      .post(`/api/tasks/${taskId}/apply`)
      .set('Authorization', `Bearer ${provider.token}`)
      .send({ message: 'I have built several Express APIs.' });

    const withdrawRes = await request(app)
      .delete(`/api/tasks/${taskId}/applications/mine`)
      .set('Authorization', `Bearer ${provider.token}`);
    expect(withdrawRes.status).toBe(200);
    expect(withdrawRes.body.task.applications).toHaveLength(0);

    // Re-apply and accept
    const applyRes = await request(app)
      .post(`/api/tasks/${taskId}/apply`)
      .set('Authorization', `Bearer ${provider.token}`)
      .send({ message: 'Re-applying with Express experience.' });
    expect(applyRes.status).toBe(200);
    expect(applyRes.body.task.applications[0].providerUniversity).toBe('NUST');
    const appId = applyRes.body.task.applications[0].id;

    // Paginated + skill search
    const pagedRes = await request(app).get('/api/tasks?skills=Express&limit=5&offset=0');
    expect(pagedRes.status).toBe(200);
    expect(pagedRes.body.total).toBeGreaterThanOrEqual(1);

    const acceptRes = await request(app)
      .post(`/api/tasks/${taskId}/applications/${appId}/accept`)
      .set('Authorization', `Bearer ${requester.token}`);
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.task.status).toBe('Assigned');

    // Task chat (participants allowed, outsider blocked)
    const chatPost = await request(app)
      .post(`/api/tasks/${taskId}/messages`)
      .set('Authorization', `Bearer ${requester.token}`)
      .send({ text: 'Please include integration tests.' });
    expect(chatPost.status).toBe(201);

    const outsiderChat = await request(app)
      .get(`/api/tasks/${taskId}/messages`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderChat.status).toBe(403);

    const provChat = await request(app)
      .get(`/api/tasks/${taskId}/messages`)
      .set('Authorization', `Bearer ${provider.token}`);
    expect(provChat.status).toBe(200);
    expect(provChat.body.messages).toHaveLength(1);

    await request(app)
      .post(`/api/tasks/${taskId}/start`)
      .set('Authorization', `Bearer ${provider.token}`);

    // Dangerous executable rejected
    const badFileRes = await request(app)
      .post(`/api/tasks/${taskId}/submit`)
      .set('Authorization', `Bearer ${provider.token}`)
      .field('text', 'Trying to upload an executable.')
      .attach('files', Buffer.from('MZ'), 'malware.exe');
    expect(badFileRes.status).toBe(400);

    const submitRes = await request(app)
      .post(`/api/tasks/${taskId}/submit`)
      .set('Authorization', `Bearer ${provider.token}`)
      .field('text', 'Delivered the API endpoints and attached proof.')
      .field('link', 'https://example.com/repo')
      .attach('files', Buffer.from('hello world deliverable'), 'deliverable.txt');
    expect(submitRes.status).toBe(200);
    const fileId = submitRes.body.task.submission.files[0].id;

    const outsiderDownload = await request(app)
      .get(`/api/files/${fileId}`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderDownload.status).toBe(403);

    const reqDownload = await request(app)
      .get(`/api/files/${fileId}`)
      .set('Authorization', `Bearer ${requester.token}`);
    expect(reqDownload.status).toBe(200);
    expect(reqDownload.text).toBe('hello world deliverable');

    const approveRes = await request(app)
      .post(`/api/tasks/${taskId}/approve`)
      .set('Authorization', `Bearer ${requester.token}`);
    expect(approveRes.status).toBe(200);

    const provMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${provider.token}`);
    expect(provMe.body.user.available).toBe(16);

    const reviewRes = await request(app)
      .post(`/api/tasks/${taskId}/review`)
      .set('Authorization', `Bearer ${requester.token}`)
      .send({ rating: 5, comment: 'Clean backend implementation!' });
    expect(reviewRes.status).toBe(201);
  });

  it('supports dispute rebuttals, 50/50 split resolution, and overdue task cancellation', async () => {
    const reqUser = await registerVerifiedStudent('Dispute Req', 'dreq@fast.edu.pk');
    const provUser = await registerVerifiedStudent('Dispute Prov', 'dprov@uet.edu.pk');
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@skillswap.com', password: 'admin123' });
    const adminToken = adminLogin.body.token;

    const future = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const created = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${reqUser.token}`)
      .send({
        title: 'Create logo variations',
        description: 'Need three vector logo variations for our club.',
        category: 'Graphic design',
        deliverables: 'SVG and PNG exports',
        reward: 8,
        deadline: future,
      });
    const taskId = created.body.task.id;

    const applied = await request(app)
      .post(`/api/tasks/${taskId}/apply`)
      .set('Authorization', `Bearer ${provUser.token}`)
      .send({ message: 'Happy to help with vector logos.' });
    const appId = applied.body.task.applications[0].id;

    await request(app)
      .post(`/api/tasks/${taskId}/applications/${appId}/accept`)
      .set('Authorization', `Bearer ${reqUser.token}`);
    await request(app)
      .post(`/api/tasks/${taskId}/start`)
      .set('Authorization', `Bearer ${provUser.token}`);
    await request(app)
      .post(`/api/tasks/${taskId}/dispute`)
      .set('Authorization', `Bearer ${reqUser.token}`)
      .send({ reason: 'Only 1 of 3 logo variations was delivered.' });

    const rebuttalRes = await request(app)
      .post(`/api/tasks/${taskId}/dispute/rebuttal`)
      .set('Authorization', `Bearer ${provUser.token}`)
      .send({ rebuttal: 'I completed 2 drafts and waited for feedback.' });
    expect(rebuttalRes.status).toBe(200);
    expect(rebuttalRes.body.task.disputeRebuttal).toBe('I completed 2 drafts and waited for feedback.');

    const resolved = await request(app)
      .post(`/api/admin/tasks/${taskId}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'split', providerShare: 3 });
    expect(resolved.status).toBe(200);
    expect(resolved.body.task.status).toBe('Completed');
    expect(resolved.body.task.providerShare).toBe(3);

    const reqAfter = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${reqUser.token}`);
    const provAfter = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${provUser.token}`);
    expect(reqAfter.body.user.available).toBe(7); // 10 - 8 + 5 refunded
    expect(reqAfter.body.user.locked).toBe(0);
    expect(provAfter.body.user.available).toBe(13); // 10 + 3 earned

    // Overdue In Progress task can be cancelled & refunded by requester
    const overdueTask = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${reqUser.token}`)
      .send({
        title: 'Overdue task test',
        description: 'Testing overdue cancellation and escrow refund.',
        category: 'Programming',
        deliverables: 'Script',
        reward: 4,
        deadline: future,
      });
    const odId = overdueTask.body.task.id;
    const odApply = await request(app)
      .post(`/api/tasks/${odId}/apply`)
      .set('Authorization', `Bearer ${provUser.token}`)
      .send({ message: 'I can work on this script.' });
    await request(app)
      .post(`/api/tasks/${odId}/applications/${odApply.body.task.applications[0].id}/accept`)
      .set('Authorization', `Bearer ${reqUser.token}`);
    await request(app)
      .post(`/api/tasks/${odId}/start`)
      .set('Authorization', `Bearer ${provUser.token}`);

    // Force deadline into the past in DB to simulate missed deadline
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    await db.query('UPDATE tasks SET deadline = $1 WHERE id = $2', [yesterday, odId]);

    const cancelRes = await request(app)
      .post(`/api/tasks/${odId}/cancel`)
      .set('Authorization', `Bearer ${reqUser.token}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.task.status).toBe('Cancelled');

    const reqRefunded = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${reqUser.token}`);
    expect(reqRefunded.body.user.available).toBe(7);
    expect(reqRefunded.body.user.locked).toBe(0);
  });
});
