import { apiRequest } from './apiClient.js';

export async function getFileBlob(id) {
  try {
    return await apiRequest(`/files/${encodeURIComponent(id)}`, { responseType: 'blob' });
  } catch (err) {
    if (err.name === 'NotFoundError') return null;
    throw err;
  }
}
