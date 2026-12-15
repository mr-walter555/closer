import { useEffect, useMemo, useState } from 'react';
import { Navigate, NavLink, useParams } from 'react-router-dom';
import { useApi } from '../../lib/api';
import { useFetch } from '../../lib/hooks';
import { usePageFocus } from '../../lib/usePageFocus';
import { useDocumentTitle } from '../../lib/useDocumentTitle';
import { Button, Skeleton } from '../../components/ui';
import { toast } from '../../components/Toast';
import { cn } from '@/lib/utils';
import { CreditCard, MessagesSquare, Receipt, Settings as SettingsIcon, Shield, Sparkles } from '@/lib/icons';
import {
  AgentSection,
  BillingSection,
  ChannelsSection,
  GeneralSection,
  PaymentsSection,
  ProfileSection,
} from './sections';
import SimulatorModal from '../inbox/SimulatorModal';

/*
  Settings — a full page: a big "Settings" title, a row of pill tabs, then the chosen section.
  Every tab uses the same two-column rows (label left, controls right). Cards appear only for
  things, never for groups of settings: a channel connection, a plan, a preview. Sections that
  edit the business share one working copy and one save bar.
*/

export const SECTIONS = [
  {
    key: 'general',
    group: 'Business',
    label: 'General',
    icon: SettingsIcon,
    description: 'Your business name, logo, currency and time zone.',
    editable: true,
  },
  {
    key: 'agent',
    group: 'Business',
    label: 'AI agent',
    icon: Sparkles,
    description: 'How {agent} talks, what she knows, and when she hands a chat to you.',
    editable: true,
  },
  {
    key: 'channels',
    group: 'Business',
    label: 'Channels',
    icon: MessagesSquare,
    description: 'Connect the apps your customers message you on. {agent} replies on every channel that’s switched on.',
    editable: true,
  },
  {
    key: 'payments',
    group: 'Business',
    label: 'Payments',
    icon: CreditCard,
    description: 'How customers pay. Bank transfer is preferred for Nigerian businesses.',
    editable: true,
  },
  {
    key: 'billing',
    group: 'Account',
    label: 'Plan & billing',
    icon: Receipt,
    description: 'Your plan, usage and invoices.',
  },
  {
    key: 'profile',
    group: 'Account',
    label: 'Profile & security',
    icon: Shield,
    description: 'Your name, email, password and sign-in.',
  },
];
/** Sections built from a Paper design. Every other section shows only its title and subtitle. */
const DESIGNED = ['general', 'channels', 'agent', 'payments', 'billing', 'profile'];

const EMPTY_SECRETS = { wa: '', ig: '', paystack: '' };

/**
 * Taller, softer fields on Settings only (the shared Input/Select stay 36px elsewhere).
 * `[role=combobox]` covers both the Select trigger and the time-zone picker button.
 * `!` beats the components' own size classes (e.g. the Select's data-[size=default]:h-9).
 */
const ROOMY_FIELDS = cn(
  '[&_[data-slot=input]]:h-12! [&_[data-slot=input]]:rounded-[10px]! [&_[data-slot=input]]:px-3.5! [&_[data-slot=input]]:text-[15px]!',
  '[&_[role=combobox]]:h-12! [&_[role=combobox]]:rounded-[10px]! [&_[role=combobox]]:px-3.5! [&_[role=combobox]]:text-[15px]!',
  '[&_[data-slot=textarea]]:rounded-[10px]! [&_[data-slot=textarea]]:px-3.5! [&_[data-slot=textarea]]:py-3!',
  '[&_button[aria-label^=Copy]]:size-12! [&_button[aria-label^=Copy]]:rounded-[10px]!',
  // Segmented switches (Theme, Tone): 4px track padding + 40px options = 48px, like the inputs.
  '[&_[data-slot=toggle-group]]:rounded-[10px]! [&_[data-slot=toggle-group-item]]:h-10! [&_[data-slot=toggle-group-item]]:rounded-lg! [&_[data-slot=toggle-group-item]]:px-4! [&_[data-slot=toggle-group-item]]:text-sm!',
  '[&_[role=radiogroup]]:rounded-[10px]! [&_[role=radiogroup]>button]:h-10! [&_[role=radiogroup]>button]:rounded-lg! [&_[role=radiogroup]>button]:text-sm!'
);

export default function Settings() {
  const { section = 'general' } = useParams();
  const headingRef = usePageFocus();
  const api = useApi();
  const business = useFetch('/business');
  const [baseline, setBaseline] = useState(null);
  const [form, setForm] = useState(null);
  const [secrets, setSecrets] = useState(EMPTY_SECRETS);
  const [saving, setSaving] = useState(false);
  const [trying, setTrying] = useState(false); // "Chat with Ada as a customer"
  const current = SECTIONS.find((s) => s.key === section);
  const agentName = business.data?.agent?.displayName || 'Your AI agent';
  useDocumentTitle(current ? `${current.label} · Settings` : 'Settings');

  // Take a working copy once the business loads (and again after each save).
  useEffect(() => {
    if (business.data && !baseline) {
      setBaseline(structuredClone(business.data));
      setForm(structuredClone(business.data));
    }
  }, [business.data, baseline]);

  const dirty = useMemo(
    () =>
      Boolean(form && baseline) &&
      (JSON.stringify(form) !== JSON.stringify(baseline) || Object.values(secrets).some(Boolean)),
    [form, baseline, secrets]
  );

  // Warn before closing or reloading the tab with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e) => e.preventDefault();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  if (!current) return <Navigate to="/settings/general" replace />;

  /** Update a nested field: set('agent.displayName', 'Ada'). */
  const set = (path, value) =>
    setForm((f) => {
      const next = structuredClone(f);
      const keys = path.split('.');
      let o = next;
      keys.slice(0, -1).forEach((k) => (o = o[k] ??= {}));
      o[keys.at(-1)] = value;
      return next;
    });

  const discard = () => {
    setForm(structuredClone(baseline));
    setSecrets(EMPTY_SECRETS);
  };

  const save = async (override) => {
    const f = override || form;
    setSaving(true);
    try {
      await api('/business', {
        method: 'PATCH',
        body: {
          name: f.name,
          currency: f.currency,
          timezone: f.timezone,
          ownerWhatsApp: f.ownerWhatsApp || '',
          briefTemplateName: f.briefTemplateName || '',
          // Only send the logo when it changed (it's a ~20KB image); null removes it.
          ...(f.logo !== baseline.logo && { logo: f.logo || null }),
          agent: { ...f.agent, maxDiscountPercent: Number(f.agent.maxDiscountPercent) || 0 },
          channels: {
            whatsapp: { ...f.channels.whatsapp, ...(secrets.wa && { accessToken: secrets.wa }) },
            instagram: { ...f.channels.instagram, ...(secrets.ig && { accessToken: secrets.ig }) },
            ...(f.channels.messenger && { messenger: { enabled: f.channels.messenger.enabled } }),
            ...(f.channels.tiktok && { tiktok: f.channels.tiktok }),
          },
          paystack: { callbackUrl: f.paystack?.callbackUrl, ...(secrets.paystack && { secretKey: secrets.paystack }) },
          bankTransfer: { ...f.bankTransfer },
        },
      });
      const fresh = await api('/business');
      setBaseline(structuredClone(fresh));
      setForm(structuredClone(fresh));
      setSecrets(EMPTY_SECRETS);
      business.setData(fresh);
      // Let the side nav pick up a new name, logo or channel straight away.
      window.dispatchEvent(new Event('closer:business-updated'));
      toast.success('Settings saved');
    } catch (e) {
      toast.error(`Couldn't save settings. ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  /** Change one field and save straight away (e.g. a channel's on/off switch). */
  const setAndSave = (path, value) => {
    const next = structuredClone(form);
    const keys = path.split('.');
    let o = next;
    keys.slice(0, -1).forEach((k) => (o = o[k] ??= {}));
    o[keys.at(-1)] = value;
    setForm(next);
    return save(next);
  };

  /**
   * A connect window or disconnect already saved on the server and returned the business:
   * take its channels (and Facebook login state) without losing other unsaved edits.
   */
  const applyBusiness = (fresh) => {
    if (!fresh?.channels) return;
    const merge = (o) =>
      o ? { ...structuredClone(o), channels: structuredClone(fresh.channels), meta: structuredClone(fresh.meta) } : o;
    setBaseline(merge);
    setForm(merge);
    business.setData(merge(business.data));
    window.dispatchEvent(new Event('closer:business-updated'));
  };

  const props = { form, set, setAndSave, secrets, setSecrets, agentName, saving, applyBusiness };

  return (
    // Settings sits on plain white (the surface token, so dark mode stays dark), not the fog canvas.
    <div className={cn('flex min-h-0 flex-1 flex-col bg-surface', ROOMY_FIELDS)}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6 lg:px-10">
            {/* ── Page title + pill tabs (one row of tabs instead of a side menu) ── */}
            <header className="pb-6">
              <h1
                ref={headingRef}
                tabIndex={-1}
                className="text-heading font-bold tracking-tight text-primary outline-none"
              >
                Settings
              </h1>
              <p className="mt-0.5 text-meta text-tertiary">Manage your business and account settings.</p>
            </header>
            <div className="flex items-center gap-3 pb-8">
              <nav aria-label="Settings sections" className="-mx-1 min-w-0 flex-1 overflow-x-auto px-1 py-1">
                <ul className="flex gap-2">
                  {SECTIONS.map((s) => (
                    <li key={s.key} className="shrink-0">
                      <NavLink
                        to={`/settings/${s.key}`}
                        replace // switching sections shouldn't stack history
                        className={({ isActive }) =>
                          cn(
                            'focus-ring inline-flex h-11 items-center rounded-full px-5 text-body whitespace-nowrap transition-colors duration-(--dur-fast)',
                            isActive
                              ? 'bg-accent font-semibold text-on-accent'
                              : 'bg-surface-active text-primary hover:bg-border'
                          )
                        }
                      >
                        {s.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>
              {section === 'agent' && form && (
                <button
                  type="button"
                  aria-pressed={Boolean(form.agent?.enabled)}
                  onClick={() => setAndSave('agent.enabled', !form.agent?.enabled)}
                  title={form.agent?.enabled ? `Turn ${agentName} off` : `Turn ${agentName} on`}
                  className={cn(
                    'focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-meta font-semibold transition-colors duration-(--dur-fast)',
                    form.agent?.enabled
                      ? 'border-success-border bg-success-subtle text-success-text'
                      : 'border-border bg-surface text-tertiary hover:text-primary'
                  )}
                >
                  <span
                    className={cn('size-1.5 rounded-full', form.agent?.enabled ? 'bg-success' : 'bg-icon-muted')}
                    aria-hidden="true"
                  />
                  {agentName} is {form.agent?.enabled ? 'on' : 'off'}
                </button>
              )}
            </div>

            {!DESIGNED.includes(section) ? null : !form ? (
              <SettingsSkeleton />
            ) : section === 'general' ? (
              <>
                <GeneralSection {...props} />
                {/* General keeps its actions inline, under the rows. */}
                <div className="mt-6 flex justify-end gap-3">
                  <Button variant="secondary" onClick={discard} disabled={!dirty || saving}>
                    Discard
                  </Button>
                  <Button variant="primary" onClick={() => save()} loading={saving} disabled={!dirty}>
                    Save changes
                  </Button>
                </div>
              </>
            ) : section === 'channels' ? (
              <ChannelsSection {...props} />
            ) : section === 'payments' ? (
              <PaymentsSection {...props} />
            ) : section === 'billing' ? (
              <BillingSection {...props} />
            ) : section === 'profile' ? (
              <ProfileSection />
            ) : section === 'agent' ? (
              <>
                <AgentSection {...props} />
                {/* The agent page keeps its actions inline, under the rows. */}
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <p className="flex-1 text-meta text-tertiary">
                    Try it:{' '}
                    <button
                      type="button"
                      onClick={() => setTrying(true)}
                      className="focus-ring rounded-sm font-semibold text-primary hover:underline"
                    >
                      Chat with {agentName} as a customer
                    </button>
                  </p>
                  <Button variant="secondary" onClick={discard} disabled={!dirty || saving}>
                    Discard
                  </Button>
                  <Button variant="primary" onClick={() => save()} loading={saving} disabled={!dirty}>
                    Save changes
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        </div>

        {/* Save bar — pinned to the bottom while something has changed. */}
        {trying && <SimulatorModal onClose={() => setTrying(false)} onSent={() => {}} viewSearch="" />}

        {dirty && section !== 'agent' && section !== 'general' && (
          <div
            role="region"
            aria-label="Unsaved changes"
            className="relative z-10 flex shrink-0 animate-fade-in items-center gap-3 border-t border-border bg-surface shadow-[0_-6px_16px_-8px_rgb(15_42_74/0.14)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6"
          >
            <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
            <span className="flex-1 text-meta font-medium text-primary">You have unsaved changes</span>
            <Button variant="tertiary" size="sm" onClick={discard} disabled={saving}>
              Discard
            </Button>
            <Button variant="primary" size="sm" onClick={() => save()} loading={saving}>
              Save changes
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading settings">
      <Skeleton className="h-28 rounded-card" />
      <Skeleton className="h-28 rounded-card" />
      <Skeleton className="h-28 rounded-card" />
    </div>
  );
}
