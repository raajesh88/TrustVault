import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

let csrfTokenInMemory = '';

export function setCsrfToken(token) {
  csrfTokenInMemory = token || '';
}

export function getCsrfTokenValue() {
  return csrfTokenInMemory;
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

export async function refreshCsrfToken() {
  const res = await api.get('/auth/csrf-token');
  setCsrfToken(res.data.csrfToken);
  return res.data.csrfToken;
}

export function extractErrorMessage(err, fallback = 'An unexpected error occurred') {
  return err?.response?.data?.error || err?.message || fallback;
}

export default api;
