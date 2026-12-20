import { apiRequest } from './apiClient.js';

export async function acceptApplication(taskId, applicationId, _actorId) {
  await apiRequest(`/tasks/${encodeURIComponent(taskId)}/applications/${encodeURIComponent(applicationId)}/accept`, {
    method: 'POST',
  });
}

export async function startWork(taskId, _actorId) {
  await apiRequest(`/tasks/${encodeURIComponent(taskId)}/start`, { method: 'POST' });
}

export async function submitWork(taskId, _actorId, { text, link = '', files = [] }) {
  if (files && files.length > 0) {
    const formData = new FormData();
    formData.append('text', text ?? '');
    formData.append('link', link ?? '');
    for (const file of files) {
      formData.append('files', file, file.webkitRelativePath || file.name);
    }
    await apiRequest(`/tasks/${encodeURIComponent(taskId)}/submit`, {
      method: 'POST',
      formData,
    });
    return;
  }

  await apiRequest(`/tasks/${encodeURIComponent(taskId)}/submit`, {
    method: 'POST',
    body: { text, link },
  });
}

export async function approveWork(taskId, _actorId) {
  await apiRequest(`/tasks/${encodeURIComponent(taskId)}/approve`, { method: 'POST' });
}

export async function requestRevision(taskId, _actorId, note) {
  await apiRequest(`/tasks/${encodeURIComponent(taskId)}/revision`, {
    method: 'POST',
    body: { note },
  });
}

export async function raiseDispute(taskId, _actorId, details) {
  const { reason, evidenceLink = '' } = typeof details === 'string' ? { reason: details } : details;
  await apiRequest(`/tasks/${encodeURIComponent(taskId)}/dispute`, {
    method: 'POST',
    body: { reason, evidenceLink },
  });
}

export async function submitDisputeRebuttal(taskId, details) {
  const { rebuttal, evidenceLink = '' } = typeof details === 'string' ? { rebuttal: details } : details;
  await apiRequest(`/tasks/${encodeURIComponent(taskId)}/dispute/rebuttal`, {
    method: 'POST',
    body: { rebuttal, evidenceLink },
  });
}

export async function cancelTask(taskId, _actorId) {
  await apiRequest(`/tasks/${encodeURIComponent(taskId)}/cancel`, { method: 'POST' });
}

export async function resolveDispute(taskId, _adminId, decision, extra = {}) {
  await apiRequest(`/admin/tasks/${encodeURIComponent(taskId)}/resolve`, {
    method: 'POST',
    body: { decision, ...extra },
  });
}

export async function resolveReviewEscalation(taskId, decision, note = '') {
  await apiRequest(`/admin/tasks/${encodeURIComponent(taskId)}/review-escalation/resolve`, {
    method: 'POST',
    body: { decision, note },
  });
}
