import { toast as hotToast, Toaster as HotToaster } from 'react-hot-toast';

let audioContext;

function ringBell() {
  if (typeof window === 'undefined') return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;

  try {
    audioContext ||= new AudioContext();
    const play = () => {
      const now = audioContext.currentTime;
      for (const [frequency, volume] of [
        [880, 0.045],
        [1320, 0.018],
      ]) {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(now);
        oscillator.stop(now + 0.29);
      }
    };

    if (audioContext.state === 'running') play();
    else
      audioContext
        .resume()
        .then(play)
        .catch(() => {});
  } catch {
    // Browsers may block sound until the user interacts with the page.
  }
}

function show(message, { type = 'info', action, duration } = {}) {
  ringBell();
  const toastDuration = duration ?? (action ? 6000 : 4000);

  if (action) {
    return hotToast.custom(
      (t) => (
        <div className="flex max-w-sm items-center gap-3 rounded-control border border-border bg-surface-raised px-4 py-3 text-meta text-primary shadow-md">
          <span className="min-w-0 flex-1">{message}</span>
          <button
            type="button"
            className="focus-ring shrink-0 rounded-sm font-semibold text-accent-text hover:underline"
            onClick={() => {
              action.onClick();
              hotToast.dismiss(t.id);
            }}
          >
            {action.label}
          </button>
        </div>
      ),
      { duration: toastDuration, position: 'top-right' }
    );
  }

  const options = { duration: toastDuration, position: 'top-right' };
  if (type === 'success') return hotToast.success(message, options);
  if (type === 'error') return hotToast.error(message, options);
  return hotToast(message, options);
}

export const toast = {
  show,
  success: (message, opts) => show(message, { ...opts, type: 'success' }),
  error: (message, opts) => show(message, { ...opts, type: 'error' }),
};

export function Toaster() {
  return (
    <HotToaster
      position="top-right"
      gutter={10}
      toastOptions={{
        duration: 4000,
        style: {
          background: 'var(--surface-raised)',
          color: 'var(--text-primary)',
          border: '1px solid var(--border)',
          borderRadius: '10px',
          padding: '12px 16px',
          fontFamily: 'var(--font-sans)',
          fontSize: '14px',
          lineHeight: '20px',
          boxShadow: 'var(--elev-sm)',
        },
        success: { iconTheme: { primary: 'var(--success)', secondary: 'var(--surface)' } },
        error: { iconTheme: { primary: 'var(--danger)', secondary: 'var(--surface)' } },
      }}
    />
  );
}
