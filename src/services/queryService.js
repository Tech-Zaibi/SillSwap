import { Query } from '../domain/models/Query.js';
import { NotFoundError, UnauthorizedError } from '../domain/errors.js';
import { getCurrentUser } from './authService.js';
import { queriesCol, usersCol, newId, now } from './storage.js';
import { notify } from './notificationService.js';

function requireAdmin() {
  const user = getCurrentUser();
  if (!user || !user.can('manageUsers')) {
    throw new UnauthorizedError('Administrator access required.');
  }
}

export async function submitQuery({ name, email, problem, userId = null }) {
  const query = new Query({
    id: newId('q'),
    name,
    email,
    problem,
    userId,
    status: 'Open',
    createdAt: now(),
    resolvedAt: null,
  }).toRecord();

  queriesCol.save([query, ...queriesCol.all()]);
  usersCol.all()
    .filter((user) => user.role === 'admin')
    .forEach((admin) => notify(admin.id, `New query from ${query.name}`, '/admin?tab=queries'));

  return query;
}

export async function listQueries() {
  requireAdmin();
  return queriesCol.all().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function markQueryResolved(queryId) {
  requireAdmin();
  const queries = queriesCol.all();
  const query = queries.find((item) => item.id === queryId);
  if (!query) throw new NotFoundError('Query not found.');

  query.status = 'Resolved';
  query.resolvedAt = now();
  queriesCol.save(queries);
  return query;
}

export async function reopenQuery(queryId) {
  requireAdmin();
  const queries = queriesCol.all();
  const query = queries.find((item) => item.id === queryId);
  if (!query) throw new NotFoundError('Query not found.');

  query.status = 'Open';
  query.resolvedAt = null;
  queriesCol.save(queries);
  return query;
}

export async function getOpenQueryCount() {
  requireAdmin();
  return queriesCol.all().filter((query) => query.status === 'Open').length;
}
