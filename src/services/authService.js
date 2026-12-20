import { User } from '../domain/models/User.js';
import { apiRequest, clearToken, getToken, setToken } from './apiClient.js';

export { getToken, clearToken };

export async function getCurrentUser() {
  if (!getToken()) return null;
  try {
    const data = await apiRequest('/auth/me');
    return data?.user ? User.fromRecord(data.user) : null;
  } catch {
    clearToken();
    return null;
  }
}

export async function register({ name, email, password, skills = [], university = '', department = '' }) {
  const data = await apiRequest('/auth/register', {
    method: 'POST',
    body: { name, email, password, skills, university, department },
  });
  setToken(data.token);
  const user = User.fromRecord(data.user);
  if (data.devVerificationCode) user.devVerificationCode = data.devVerificationCode;
  return user;
}

export async function verifyEmail(code) {
  const data = await apiRequest('/auth/verify-email', {
    method: 'POST',
    body: { code },
  });
  return User.fromRecord(data.user);
}

export async function resendVerification() {
  return apiRequest('/auth/resend-verification', { method: 'POST' });
}

export async function login(email, password) {
  const data = await apiRequest('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  setToken(data.token);
  return User.fromRecord(data.user);
}

export async function loginAs(userId) {
  const data = await apiRequest('/auth/demo-login', {
    method: 'POST',
    body: { userId },
  });
  setToken(data.token);
  return User.fromRecord(data.user);
}

export function logout() {
  clearToken();
}

export async function getUser(id) {
  const data = await apiRequest(`/users/${encodeURIComponent(id)}`);
  return User.fromRecord(data.user);
}

export async function listUsers() {
  const data = await apiRequest('/users');
  return (data.users || []).map((u) => User.fromRecord(u));
}

export async function updateProfile(_userId, { name, bio, university, department, skills, avatar }) {
  const data = await apiRequest('/users/me', {
    method: 'PATCH',
    body: { name, bio, university, department, skills, avatar },
  });
  return User.fromRecord(data.user);
}

export async function uploadAvatar(file) {
  const formData = new FormData();
  formData.append('avatar', file, file.name || 'avatar.png');
  const data = await apiRequest('/users/me/avatar', {
    method: 'POST',
    formData,
  });
  return User.fromRecord(data.user);
}
