import { toast as sonner } from 'sonner';
import { Toaster as ShadToaster } from '@/components/shadcn/sonner';

/* Toasts, backed by Sonner. Call toast.error('…') / toast.success('…') from anywhere;
   <Toaster /> (mounted once in main.jsx) renders them bottom-right.
   Options: { action: { label, onClick }, duration } */

function show(message, { type = 'info', action, duration } = {}) {
  const fn = type === 'success' ? sonner.success : type === 'error' ? sonner.error : sonner;
  return fn(message, {
    duration: duration ?? (action ? 6000 : 4000),
    action: action && { label: action.label, onClick: () => action.onClick() },
  });
}

export const toast = {
  show,
  success: (message, opts) => show(message, { ...opts, type: 'success' }),
  error: (message, opts) => show(message, { ...opts, type: 'error' }),
};

export function Toaster() {
  return <ShadToaster position="bottom-right" visibleToasts={3} closeButton />;
}
