/**
 * Live dashboard updates over Server-Sent Events (/api/events).
 * One stream per tab; pages subscribe to the event types they care about through useFetch.
 * Falls back to normal polling whenever the stream is down (or in demo mode).
 */
const listeners = new Set();
const statusListeners = new Set();
let connected = false;
let runner = null;

export const isLiveConnected = () => connected;

export function onLiveEvent(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function onLiveStatus(fn) {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

function setConnected(next) {
  if (connected === next) return;
  connected = next;
  for (const fn of [...statusListeners]) fn(next);
}

function dispatch(event) {
  if (event?.type === 'ready') {
    setConnected(true);
    return;
  }
  for (const fn of [...listeners]) {
    try {
      fn(event);
    } catch {
      /* ignore listener errors */
    }
  }
}

/**
 * Start the reconnect loop once per tab. `open(signal, onEvent)` should resolve only when the
 * stream ends; the loop retries after a short pause.
 */
export function startLive(open) {
  if (runner) return runner.stop;
  const state = { stopped: false, controller: null };
  const loop = async () => {
    while (!state.stopped) {
      state.controller = new AbortController();
      try {
        await open(state.controller.signal, dispatch);
      } catch {
        /* connection failed or dropped */
      }
      setConnected(false);
      if (state.stopped) break;
      await new Promise((r) => setTimeout(r, 3000));
    }
  };
  runner = {
    stop: () => {
      state.stopped = true;
      state.controller?.abort();
      runner = null;
      setConnected(false);
    },
  };
  loop();
  return runner.stop;
}

/** Which live event types should make a fetch for this API path reload. */
export function liveTypesForPath(path = '') {
  if (/^\/conversations/.test(path)) return ['conversation'];
  if (/^\/orders/.test(path)) return ['order', 'conversation'];
  if (/^\/business\b/.test(path)) return ['business'];
  if (/^\/products/.test(path)) return ['product'];
  if (/^\/customers/.test(path)) return ['customer', 'conversation'];
  if (/^\/(stats|briefs)/.test(path)) return ['order', 'conversation'];
  if (/^\/delivery-zones/.test(path)) return ['business'];
  return [];
}
