import { STATUS } from '../domain/taskStatus.js';
import { apiRequest } from './apiClient.js';

function buildTaskQuery({ search = '', category = '', minReward = '', maxReward = '', sort = 'newest', status = STATUS.OPEN, skills = [], limit, offset } = {}) {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (category) params.set('category', category);
  if (minReward !== '' && minReward !== undefined) params.set('minReward', String(minReward));
  if (maxReward !== '' && maxReward !== undefined) params.set('maxReward', String(maxReward));
  if (sort) params.set('sort', sort);
  if (status !== undefined && status !== null) params.set('status', status);
  if (Array.isArray(skills) && skills.length > 0) params.set('skills', skills.join(','));
  if (limit !== undefined && limit !== null) params.set('limit', String(limit));
  if (offset !== undefined && offset !== null) params.set('offset', String(offset));
  return params.toString();
}

export async function createTask(_userId, data) {
  const res = await apiRequest('/tasks', { method: 'POST', body: data });
  return res.task;
}

export async function updateTask(taskId, data) {
  const res = await apiRequest(`/tasks/${encodeURIComponent(taskId)}`, { method: 'PATCH', body: data });
  return res.task;
}

export async function listTasks(filters = {}) {
  const qs = buildTaskQuery(filters);
  const res = await apiRequest(`/tasks${qs ? `?${qs}` : ''}`);
  return res.tasks;
}

export async function listTasksPaged(filters = {}) {
  const qs = buildTaskQuery(filters);
  return apiRequest(`/tasks${qs ? `?${qs}` : ''}`);
}

export async function getTask(id) {
  const res = await apiRequest(`/tasks/${encodeURIComponent(id)}`);
  return res.task;
}

export async function applyToTask(taskId, _providerId, message) {
  const res = await apiRequest(`/tasks/${encodeURIComponent(taskId)}/apply`, {
    method: 'POST',
    body: { message },
  });
  return res.task;
}

export async function withdrawApplication(taskId) {
  const res = await apiRequest(`/tasks/${encodeURIComponent(taskId)}/applications/mine`, {
    method: 'DELETE',
  });
  return res.task;
}

export async function listMyTasks(_userId) {
  return apiRequest('/tasks/mine');
}

export async function getTaskMessages(taskId) {
  const res = await apiRequest(`/tasks/${encodeURIComponent(taskId)}/messages`);
  return res.messages;
}

export async function postTaskMessage(taskId, text) {
  const res = await apiRequest(`/tasks/${encodeURIComponent(taskId)}/messages`, {
    method: 'POST',
    body: { text },
  });
  return res.message;
}
