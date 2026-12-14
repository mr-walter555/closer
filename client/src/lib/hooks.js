import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from './api';
import { isLiveConnected, liveTypesForPath, onLiveEvent, onLiveStatus } from './live';

/** Fetch data, optionally re-polling every `interval` ms while the tab is visible. */
export function useFetch(path, { interval, deps = [] } = {}) {
  const api = useApi();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [live, setLive] = useState(isLiveConnected());
  const alive = useRef(true);

  const load = useCallback(async () => {
    if (!path) return;
    try {
      const d = await api(path);
      if (alive.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (alive.current) setError(e);
    } finally {
      if (alive.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, path, ...deps]);

  useEffect(() => onLiveStatus(setLive), []);

  useEffect(() => {
    alive.current = true;
    setLoading(Boolean(path));
    load();
    const types = liveTypesForPath(path);
    let debounce;
    const unsubscribe = types.length
      ? onLiveEvent((event) => {
          if (!types.includes(event?.type)) return;
          clearTimeout(debounce);
          debounce = setTimeout(load, 120);
        })
      : null;
    // With the live stream up, polling is only a slow safety net; otherwise poll at the asked rate.
    let t;
    if (interval) {
      const gap = live ? Math.max(interval, 30_000) : interval;
      t = setInterval(() => document.visibilityState === 'visible' && load(), gap);
    }
    return () => {
      alive.current = false;
      unsubscribe?.();
      clearTimeout(debounce);
      clearInterval(t);
    };
  }, [load, interval, path, live]);

  return { data, error, loading, reload: load, setData };
}

export const money = (n, currency = 'NGN') =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n || 0);

export function timeAgo(date) {
  if (!date) return '';
  const s = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return new Date(date).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
}
