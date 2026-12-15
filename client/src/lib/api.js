// Where data comes from:
//  - Demo: every request is answered by the in-memory demo data in ./mock.js. Default for
//    `npm run dev`; a production build needs VITE_DEMO=true to use it (e.g. a public demo site).
//  - Real server: set VITE_DEMO=false in client/.env (the default for production builds). Sign-in uses Clerk when
//    VITE_CLERK_PUBLISHABLE_KEY is set; otherwise the server's DEV_AUTH_USER_ID is used.
import { useAuth } from '@clerk/clerk-react';
import { useCallback, useEffect } from 'react';
import { mockRequest } from './mock';
import { startLive } from './live';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

// VITE_DEMO=true/false decides. Unset: the dev server (npm run dev) uses demo data, a production
// build uses the real server, so a forgotten setting can't make a live site show fake data.
const demoSetting = import.meta.env.VITE_DEMO;
export const DEMO =
  demoSetting === undefined || demoSetting === '' ? Boolean(import.meta.env.DEV) : demoSetting !== 'false';

// Clear the old saved choice, from when demo mode was remembered between visits.
try {
  localStorage.removeItem('closer.demo');
} catch {
  /* ignore */
}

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

/** Attaches the Clerk session token to each request. */
function useClerkApi() {
  const { getToken } = useAuth();
  return useCallback(async (path, opts) => request(path, { ...opts, token: await getToken() }), [getToken]);
}
function useDevApi() {
  return useCallback((path, opts) => request(path, opts), []);
}

/** Returns api(path, { method, body }): demo data, or the real server (see the top of this file). */
export const useApi = CLERK_ENABLED ? useClerkApi : useDevApi;

/** Reads an SSE response body and calls onEvent for every `data:` payload. */
async function readEventStream(res, onEvent) {
  if (!res.ok || !res.body) throw new Error(`Live updates failed (${res.status})`);
  onEvent({ type: 'ready' });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      for (const line of block.split('\n')) {
        if (!line.startsWith('data:')) continue;
        try {
          onEvent(JSON.parse(line.slice(5).trim()));
        } catch {
          /* ignore malformed frames */
        }
      }
    }
  }
}

async function openEventStream({ token, signal, onEvent }) {
  const res = await fetch(`${API_URL}/api/events`, {
    headers: {
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(businessStore.get() ? { 'X-Business-Id': businessStore.get() } : {}),
    },
    signal,
  });
  await readEventStream(res, onEvent);
}

function useDevLive() {
  useEffect(() => {
    if (DEMO) return undefined;
    return startLive((signal, onEvent) => openEventStream({ signal, onEvent }));
  }, []);
}

function useClerkLive() {
  const { getToken } = useAuth();
  useEffect(() => {
    if (DEMO) return undefined;
    return startLive(async (signal, onEvent) => openEventStream({ token: await getToken(), signal, onEvent }));
  }, [getToken]);
}

/** Opens the live-update stream for the signed-in business. Call once at the app shell. */
export const useLiveStream = CLERK_ENABLED ? useClerkLive : useDevLive;
