import { useAuth } from '@clerk/clerk-react';
import { useCallback } from 'react';
import { mockRequest } from './mock';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
// Demo mode: open the app with ?demo to use fake in-memory data (no backend needed); ?demo=off turns it off.
export const DEMO = (() => {
  try {
    const flag = new URLSearchParams(window.location.search).get('demo');
    if (flag !== null) localStorage.setItem('closer.demo', flag === 'off' ? '0' : '1');
    return localStorage.getItem('closer.demo') === '1';
  } catch {
    return new URLSearchParams(window.location.search).has('demo');
  }
})();
export const CLERK_ENABLED = !DEMO && Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);

export const businessStore = {
  get: () => localStorage.getItem('closer.businessId') || '',
  set: (id) => localStorage.setItem('closer.businessId', id),
};

async function request(path, { method = 'GET', body, token } = {}) {
  if (DEMO) return mockRequest(path, { method, body });
  const res = await fetch(`${API_URL}/api${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(businessStore.get() ? { 'X-Business-Id': businessStore.get() } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function useClerkApi() {
  const { getToken } = useAuth();
  return useCallback(async (path, opts) => request(path, { ...opts, token: await getToken() }), [getToken]);
}
function useDevApi() {
  return useCallback((path, opts) => request(path, opts), []);
}

/** Returns api(path, { method, body }) with auth + business headers attached. */
export const useApi = CLERK_ENABLED ? useClerkApi : useDevApi;
