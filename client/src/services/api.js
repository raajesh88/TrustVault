import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

let csrfTokenInMemory = '';
let unauthorizedHandler = null;

export function setCsrfToken(token) {
  csrfTokenInMemory = token || '';
}

export function getCsrfTokenValue() {
  return csrfTokenInMemory;
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null;
}

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const method = (config.method || 'get').toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfTokenInMemory) {
    config.headers['X-CSRF-Token'] = csrfTokenInMemory;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || '';
    const code = error?.response?.data?.code;

    // If an active session expired on the server, clear stale auth/CSRF state
    if (status === 401 && !url.includes('/auth/login') && !url.includes('/auth/me')) {
      setCsrfToken('');
      if (unauthorizedHandler) {
        unauthorizedHandler();
      }
    } else if (status === 403 && code === 'CSRF_INVALID') {
      setCsrfToken('');
    }

    return Promise.reject(error);
  }
);

export async function refreshCsrfToken() {
  const res = await api.get('/auth/csrf-token');
  setCsrfToken(res.data.csrfToken);
  return res.data.csrfToken;
}

export async function decodeBlobError(err, fallback = 'An unexpected error occurred') {
  if (err?.response?.data instanceof Blob) {
    try {
      const text = await err.response.data.text();
      const parsed = JSON.parse(text);
      if (parsed?.error) return parsed.error;
    } catch {
      // fall through to standard message extraction
    }
  }
  return extractErrorMessage(err, fallback);
}

export function extractErrorMessage(err, fallback = 'An unexpected error occurred') {
  return err?.response?.data?.error || err?.message || fallback;
}

export default api;
