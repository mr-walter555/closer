import { useEffect, useState } from 'react';
import { CheckCircle, WarningCircle, X } from '@phosphor-icons/react';

/* A tiny toast system. Call toast.error('…') / toast.success('…') from anywhere;
   <Toaster /> (mounted once in main.jsx) renders them bottom-right. */

const listeners = new Set();
let nextId = 1;

function emit(t) {
  listeners.forEach((fn) => fn(t));
}

function show(message, { type = 'info', action, duration } = {}) {
  const t = { id: nextId++, message, type, action, duration: duration ?? (action ? 6000 : 4000) };
  emit(t);
  return t.id;
}

export const toast = {
  show,
  success: (message, opts) => show(message, { ...opts, type: 'success' }),
  error: (message, opts) => show(message, { ...opts, type: 'error' }),
};

export function Toaster() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    const add = (t) => setItems((list) => [...list.slice(-2), t]); // keep at most 3
    listeners.add(add);
    return () => listeners.delete(add);
  }, []);

  const dismiss = (id) => setItems((list) => list.filter((t) => t.id !== id));

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col items-end gap-2 sm:left-auto" aria-live="polite">
      {items.map((t) => (
        <ToastItem key={t.id} t={t} onDismiss={() => dismiss(t.id)} />
      ))}
    </div>
  );
}

function ToastItem({ t, onDismiss }) {
  const [paused, setPaused] = useState(false);

  // Auto-dismiss, paused while hovered or focused so people can read and act.
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(onDismiss, t.duration);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);

  const Icon = t.type === 'error' ? WarningCircle : t.type === 'success' ? CheckCircle : null;
  return (
    <div
      role={t.type === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex w-full max-w-sm animate-pop-in items-center gap-3 rounded-control bg-inverse py-2 pl-4 pr-2 text-body text-inverse-text shadow-lg"
    >
      {Icon && <Icon size={18} weight="fill" className={`shrink-0 ${t.type === 'error' ? 'text-danger' : 'text-success'}`} />}
      <span className="min-w-0 flex-1 py-1">{t.message}</span>
      {t.action && (
        <button
          type="button"
          onClick={() => {
            t.action.onClick();
            onDismiss();
          }}
          className="tap focus-ring shrink-0 rounded-chip px-2 py-1 text-body font-semibold text-inverse-text underline-offset-4 hover:underline"
        >
          {t.action.label}
        </button>
      )}
      <button type="button" onClick={onDismiss} className="tap focus-ring grid h-7 w-7 shrink-0 place-items-center rounded-chip text-inverse-muted transition-colors duration-(--dur-fast) hover:text-inverse-text" aria-label="Dismiss">
        <X size={14} />
      </button>
    </div>
  );
}
