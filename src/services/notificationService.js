import { apiRequest, getToken } from './apiClient.js';

export async function listNotifications(_userId) {
  const res = await apiRequest('/notifications');
  return res.notifications;
}

export async function unreadCount(_userId) {
  const res = await apiRequest('/notifications/unread-count');
  return res.count;
}

export async function markRead(id) {
  await apiRequest(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
}

export async function markAllRead(_userId) {
  await apiRequest('/notifications/read-all', { method: 'POST' });
}

export function subscribeNotifications(handlers) {
  if (typeof EventSource === 'undefined') return () => {};
  const token = getToken();
  if (!token) return () => {};

  const onNotification = typeof handlers === 'function' ? handlers : handlers?.onNotification;
  const onTaskMessage = typeof handlers === 'object' ? handlers?.onTaskMessage : undefined;

  const source = new EventSource(`/api/notifications/stream?token=${encodeURIComponent(token)}`);
  source.addEventListener('notification', (event) => {
    try {
      onNotification?.(JSON.parse(event.data));
    } catch {
      /* ignore malformed SSE payload */
    }
  });
  source.addEventListener('task_message', (event) => {
    try {
      onTaskMessage?.(JSON.parse(event.data));
    } catch {
      /* ignore malformed SSE payload */
    }
  });
  return () => source.close();
}
