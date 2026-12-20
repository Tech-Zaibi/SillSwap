import {
  AppError,
  AuthError,
  InsufficientTokensError,
  InvalidAmountError,
  InvalidTransitionError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../domain/errors.js';

const TOKEN_KEY = 'skillswap:token';
let memoryToken = null;

function safeStorage() {
  try {
    const store = typeof window !== 'undefined' ? window.localStorage : globalThis.localStorage;
    if (store && typeof store.getItem === 'function') return store;
  } catch {
    /* ignore */
  }
  return null;
}

export function getToken() {
  try {
    const store = safeStorage();
    return store ? store.getItem(TOKEN_KEY) || null : memoryToken;
  } catch {
    return memoryToken;
  }
}

export function setToken(token) {
  memoryToken = token || null;
  try {
    const store = safeStorage();
    if (!store) return;
    if (token) store.setItem(TOKEN_KEY, token);
    else store.removeItem(TOKEN_KEY);
  } catch {
    /* ignore storage errors in restricted environments */
  }
}

export function clearToken() {
  setToken(null);
}

function buildError(payload = {}, status = 500) {
  const msg = payload.error || 'Request failed.';
  switch (payload.code) {
    case 'ValidationError':
      return new ValidationError(msg, payload.fields || {});
    case 'AuthError':
      return new AuthError(msg);
    case 'UnauthorizedError':
      return new UnauthorizedError(msg);
    case 'NotFoundError':
      return new NotFoundError(msg);
    case 'InvalidAmountError':
      return new InvalidAmountError();
    case 'InsufficientTokensError':
      return new InsufficientTokensError(payload.needed ?? 0, payload.available ?? 0);
    case 'InvalidTransitionError': {
      const err = new InvalidTransitionError('', '');
      err.message = msg;
      return err;
    }
    default:
      if (status === 401) return new AuthError(msg);
      if (status === 403) return new UnauthorizedError(msg);
      if (status === 404) return new NotFoundError(msg);
      return new AppError(msg);
  }
}

export async function apiRequest(path, { method = 'GET', body, formData, responseType = 'json' } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let requestBody;
  if (formData) {
    requestBody = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    requestBody = JSON.stringify(body);
  }

  const res = await fetch(`/api${path}`, { method, headers, body: requestBody });
  if (!res.ok) {
    let payload = {};
    try {
      payload = await res.json();
    } catch {
      payload = { error: res.statusText || 'Request failed.' };
    }
    throw buildError(payload, res.status);
  }

  if (responseType === 'blob') return res.blob();
  if (res.status === 204) return null;
  return res.json();
}
