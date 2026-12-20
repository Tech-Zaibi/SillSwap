import { apiRequest } from './apiClient.js';

export async function submitQuery({ name, email, problem }) {
  const res = await apiRequest('/queries', {
    method: 'POST',
    body: { name, email, problem },
  });
  return res.query;
}

export async function listQueries() {
  const res = await apiRequest('/admin/queries');
  return res.queries;
}

export async function markQueryResolved(queryId) {
  const res = await apiRequest(`/admin/queries/${encodeURIComponent(queryId)}/status`, {
    method: 'PATCH',
    body: { status: 'Resolved' },
  });
  return res.query;
}

export async function reopenQuery(queryId) {
  const res = await apiRequest(`/admin/queries/${encodeURIComponent(queryId)}/status`, {
    method: 'PATCH',
    body: { status: 'Open' },
  });
  return res.query;
}

export async function getOpenQueryCount() {
  const res = await apiRequest('/admin/queries/open-count');
  return res.count;
}
