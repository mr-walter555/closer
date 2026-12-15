import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, Circle, CircleCheck, X } from '@/lib/icons';
import { useFetch } from '../lib/hooks';
import { businessStore } from '../lib/api';

const KEY = () => `closer.setup.dismissed.${businessStore.get()}`;
const read = () => {
  try {
    return localStorage.getItem(KEY()) === '1';
  } catch {
    return false;
  }
};

/**
 * "Get set up · 3 of 5" card. Each step is derived from real data, links to the place
 * to finish it, and the card disappears once everything is done (or when dismissed).
 */
export default function SetupChecklist({ hasConversations }) {
  const business = useFetch('/business');
  const products = useFetch('/products');
  const [dismissed, setDismissed] = useState(read);
  const [open, setOpen] = useState(false);

  const b = business.data;
  if (!b || !products.data || dismissed) return null;

  const steps = [
    {
      label: 'Connect WhatsApp or Instagram',
      done:
        (b.channels?.whatsapp?.enabled && b.channels?.whatsapp?.hasToken) ||
        (b.channels?.instagram?.enabled && b.channels?.instagram?.hasToken),
      to: '/settings/channels',
    },
    { label: 'Add the products you sell', done: products.data.some((p) => p.active), to: '/products' },
    { label: 'Write the rules your AI follows', done: Boolean(b.agent?.instructions?.trim()), to: '/settings/agent' },
    {
      label: 'Add payment details',
      done: Boolean(b.bankTransfer?.accountNumber || b.paystack?.hasKey),
      to: '/settings/payments',
    },
    { label: 'Receive your first message', done: hasConversations, to: '/settings/channels' },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;
  const next = steps.find((s) => !s.done);

  const dismiss = () => {
    try {
      localStorage.setItem(KEY(), '1');
    } catch {
      /* ignore */
    }
    setDismissed(true);
  };

  return (
    <section aria-label="Setup progress" className="m-2 border border-border bg-surface-raised p-3 shadow-sm">
      <div className="flex items-center gap-2">
        <h2 className="text-body font-semibold">Get set up</h2>
        <span className="text-meta tabular-nums text-secondary">
          {doneCount} of {steps.length}
        </span>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="icon-btn-sm ml-auto"
          aria-expanded={open}
          aria-label={open ? 'Hide steps' : 'Show all steps'}
        >
          <ChevronDown size={14} className={`transition-transform duration-(--dur-fast) ${open ? 'rotate-180' : ''}`} />
        </button>
        <button type="button" onClick={dismiss} className="icon-btn-sm -mr-1" aria-label="Dismiss setup checklist">
          <X size={14} />
        </button>
      </div>

      <div
        className="mt-2 h-1 overflow-hidden rounded-full bg-surface-active"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={doneCount}
        aria-label="Setup progress"
      >
        <div
          className="h-full rounded-full bg-success transition-[width] duration-(--dur-slow) ease-out"
          style={{ width: `${(doneCount / steps.length) * 100}%` }}
        />
      </div>

      {open ? (
        <ul className="mt-3 space-y-1">
          {steps.map((s) => (
            <li key={s.label}>
              <Link
                to={s.to}
                className={`focus-ring flex h-8 items-center gap-2 rounded-md px-1 text-meta transition-colors duration-(--dur-fast) hover:bg-surface-hover ${s.done ? 'text-tertiary line-through decoration-border-strong' : 'text-primary'}`}
              >
                {s.done ? (
                  <CircleCheck size={16} className="shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <Circle size={16} className="shrink-0 text-icon-muted" aria-hidden="true" />
                )}
                {s.label}
                <span className="sr-only">{s.done ? '(done)' : '(to do)'}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Link
          to={next.to}
          className="focus-ring group mt-3 flex items-center justify-between rounded-md text-meta font-medium text-primary hover:underline"
        >
          Next: {next.label}
          <ArrowRight
            size={14}
            aria-hidden="true"
            className="text-icon transition-transform duration-(--dur-fast) group-hover:translate-x-0.5"
          />
        </Link>
      )}
    </section>
  );
}
