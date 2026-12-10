import { apiRequest } from './apiClient.js';

export async function addReview(taskId, _reviewerId, { rating, comment = '' }) {
  const res = await apiRequest(`/tasks/${encodeURIComponent(taskId)}/review`, {
    method: 'POST',
    body: { rating, comment },
  });
  return res.review;
}

export async function getReviewsForUser(userId) {
  const res = await apiRequest(`/users/${encodeURIComponent(userId)}/reviews`);
  return res.reviews;
}

export async function getReviewForTask(taskId) {
  const res = await apiRequest(`/tasks/${encodeURIComponent(taskId)}/review`);
  return res.review;
}

export async function getRating(userId) {
  const res = await apiRequest(`/users/${encodeURIComponent(userId)}/reviews`);
  return res.rating;
}
