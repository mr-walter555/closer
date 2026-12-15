import { useEffect, useState } from 'react';
import { Check, Info, Loader2, TriangleAlert } from 'lucide-react';
import { DEMO } from '../../lib/api';
import { useFetch } from '../../lib/hooks';
import { loadFacebookSdk } from '../../lib/meta';
import { ChannelLogo } from '../../components/ChannelBadge';
import { cn } from '@/lib/utils';

/* ── Building blocks ──────────────────────────────────────────────── */

export function Stepper({ steps, current }) {
  return (
    <ol className="flex flex-wrap items-center justify-center gap-x-2 gap-y-2" aria-label="Progress">
      {steps.map((label, i) => {
        const state = i < current ? 'done' : i === current ? 'now' : 'todo';
        return (
          <li
            key={label}
            className="flex shrink-0 items-center gap-2"
            aria-current={state === 'now' ? 'step' : undefined}
          >
            <span
              className={cn(
                'grid size-5 shrink-0 place-items-center rounded-full text-caption font-semibold tabular-nums',
                state === 'done' && 'bg-success text-white',
                state === 'now' && 'bg-primary text-surface',
                state === 'todo' && 'border border-border-strong text-tertiary'
              )}
            >
              {state === 'done' ? <Check size={11} strokeWidth={3.5} aria-hidden="true" /> : i + 1}
            </span>
            <span
              className={cn(
                'text-caption whitespace-nowrap',
                state === 'todo' ? 'text-tertiary' : 'font-medium text-primary'
              )}
            >
              {label}
            </span>
            {i < steps.length - 1 && <span className="h-px w-5 bg-border-strong sm:w-8" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

export const SectionTitle = ({ children }) => (
  <h3 className="text-[15px] leading-[18px] font-semibold text-primary">{children}</h3>
);

export function Need({ icon: Icon, warn = false, title, children }) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-lg',
          warn ? 'bg-warning-subtle text-warning-text' : 'bg-accent-subtle text-accent-text'
        )}
      >
        <Icon size={16} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-body leading-[18px] font-semibold text-primary">{title}</p>
        <p className="mt-0.5 text-meta leading-[19px] text-secondary">{children}</p>
      </div>
    </li>
  );
}

export function Note({ warn = false, children }) {
  const Icon = warn ? TriangleAlert : Info;
  return (
    <div
      className={cn(
        'flex gap-2.5 rounded-[10px] px-3.5 py-3 text-meta leading-[19px]',
        warn ? 'bg-warning-subtle text-warning-text' : 'bg-accent-subtle text-secondary'
      )}
    >
      <Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** A radio or checkbox card. */
export function ChoiceCard({
  role = 'radio',
  checked,
  onClick,
  title,
  detail,
  badge,
  badgeTone = 'success',
  leading,
  className,
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={checked}
      onClick={onClick}
      className={cn(
        // No browser outline or grey focus glow; keyboard focus shows as the accent border instead.
        'flex w-full items-center gap-3 rounded-[10px] border bg-surface outline-none focus:outline-none focus-visible:border-accent px-4 py-3.5 text-left transition-[border-color,box-shadow] duration-(--dur-fast)',
        // Selected: the app's accent border + soft halo (same as focused search fields).
        checked
          ? 'border-accent shadow-[0_0_0_3px_var(--accent-subtle-border)]'
          : 'border-border hover:border-border-strong',
        className
      )}
    >
      {role === 'radio' ? (
        <span
          className={cn(
            'grid size-[18px] shrink-0 place-items-center rounded-full border-[1.5px] transition-colors',
            checked ? 'border-accent' : 'border-border-strong'
          )}
        >
          {checked && <span className="size-2 rounded-full bg-accent" />}
        </span>
      ) : (
        <span
          className={cn(
            'grid size-[18px] shrink-0 place-items-center rounded-[5px] transition-colors',
            checked ? 'bg-accent text-on-accent' : 'border-[1.5px] border-border-strong'
          )}
        >
          {checked && <Check size={11} strokeWidth={3.5} aria-hidden="true" />}
        </span>
      )}
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-5 font-semibold text-primary">{title}</span>
        {detail && <span className="block text-meta leading-[18px] text-secondary">{detail}</span>}
      </span>
      {badge && <Pill tone={badgeTone}>{badge}</Pill>}
    </button>
  );
}

export function Pill({ tone = 'success', children }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2 py-0.5 text-caption font-semibold whitespace-nowrap',
        tone === 'success' ? 'bg-success-subtle text-success-text' : 'bg-warning-subtle text-warning-text'
      )}
    >
      {children}
    </span>
  );
}

/** One line of a checklist: done, busy, error or waiting. */
export function CheckRow({ state, title, detail, action }) {
  return (
    <li className="flex items-start gap-3 border-b border-border px-4 py-3.5 last:border-b-0">
      {state === 'done' ? (
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-success text-white">
          <Check size={11} strokeWidth={3.5} aria-hidden="true" />
        </span>
      ) : state === 'error' ? (
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-warning text-[11px] font-bold text-white">
          !
        </span>
      ) : state === 'busy' ? (
        <Loader2 size={20} className="shrink-0 animate-spin text-primary" aria-hidden="true" />
      ) : (
        <span className="size-5 shrink-0 rounded-full border-[1.5px] border-border-strong" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-body leading-5 font-semibold text-primary">{title}</p>
        {detail && <div className="mt-0.5 text-meta leading-[18px] text-secondary">{detail}</div>}
      </div>
      {action}
    </li>
  );
}

export const CheckList = ({ children }) => <ul className="rounded-xl border border-border bg-surface">{children}</ul>;

export function FacebookButton({ disabled, onClick, children = 'Continue with Facebook' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#1877F2] px-4 text-[15px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
    >
      <ChannelLogo channel="facebook" size={18} />
      {children}
    </button>
  );
}

/** "Finish in the Facebook window" card with Reopen, then Meta's steps. */
export function WaitingForFacebook({ steps, note, onReopen }) {
  return (
    <>
      <div className="flex items-center gap-3.5 rounded-xl border border-border bg-surface p-4">
        <Loader2 size={36} className="shrink-0 animate-spin text-[#1877F2]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-5 font-semibold text-primary">Finish in the Facebook window</p>
          <p className="text-meta leading-[18px] text-secondary">
            We'll carry on here when you're done. Closed it by mistake?
          </p>
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={onReopen}>
          Reopen window
        </button>
      </div>
      <SectionTitle>What you'll do there</SectionTitle>
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={s} className="flex items-start gap-3">
            <span className="w-6 shrink-0 text-meta leading-5 font-semibold text-accent-text tabular-nums">
              {String(i + 1).padStart(2, '0')}
            </span>
            <span className="text-body leading-5 text-primary">{s}</span>
          </li>
        ))}
      </ol>
      <Note>{note}</Note>
    </>
  );
}

/** Watches the inbox for a new message on these channels since the test began. */
export function useTestMessage(channels, since) {
  const convs = useFetch('/conversations?limit=20', { interval: 3000 });
  const hit = (convs.data || []).find((c) => channels.includes(c.channel) && new Date(c.lastMessageAt) > since);
  return hit || null;
}

export function TestStatus({ hit, agentName }) {
  return hit ? (
    <span className="flex items-center gap-2 text-meta font-medium text-success-text" role="status">
      <Check size={14} strokeWidth={3} aria-hidden="true" /> Message received. {agentName} is replying.
    </span>
  ) : (
    <span className="flex items-center gap-2 text-meta font-medium text-secondary" role="status">
      <span className="size-2 animate-pulse rounded-full bg-success" aria-hidden="true" /> Waiting for your message…
    </span>
  );
}

export const errorText = (e) => e?.message || 'Something went wrong. Please try again.';

/** Load the Facebook SDK as soon as a connect window opens, so the click can open the popup. */
export function useMetaSdk() {
  const config = useFetch(DEMO ? null : '/channels/meta-config');
  const [ready, setReady] = useState(DEMO);
  const [problem, setProblem] = useState(null);
  useEffect(() => {
    if (DEMO || !config.data) return;
    if (!config.data.ready) {
      setProblem(
        "Closer's Meta app isn't set up yet, so this can't open Facebook. Add META_APP_ID and META_APP_SECRET on the server."
      );
      return;
    }
    loadFacebookSdk(config.data)
      .then(() => setReady(true))
      .catch((e) => setProblem(e.message));
  }, [config.data]);
  return {
    config: DEMO ? { demo: true } : config.data,
    ready,
    problem: problem || (config.error && errorText(config.error)),
  };
}
