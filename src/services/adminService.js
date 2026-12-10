import { apiRequest } from './apiClient.js';

export async function getStats(_adminId) {
  const res = await apiRequest('/admin/stats');
  return res.stats;
}

export async function setSuspended(_adminId, userId, suspended) {
  await apiRequest(`/admin/users/${encodeURIComponent(userId)}/suspend`, {
    method: 'PATCH',
    body: { suspended },
  });
}

export async function listAllTasks(_adminId) {
  const res = await apiRequest('/admin/tasks');
  return res.tasks;
}

export async function listAllTransactions(_adminId) {
  const res = await apiRequest('/admin/transactions');
  return res.transactions;
}
