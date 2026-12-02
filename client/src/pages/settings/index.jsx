import { useEffect, useMemo, useState } from 'react';
import { Navigate, NavLink, useParams } from 'react-router-dom';
import { useApi } from '../../lib/api';
import { useFetch } from '../../lib/hooks';
import { useDocumentTitle } from '../../lib/useDocumentTitle';
import { usePageFocus } from '../../lib/usePageFocus';
import { Button, PageHeader, Skeleton } from '../../components/ui';
import { toast } from '../../components/Toast';
import { AgentSection, ChannelsSection, GeneralSection, PaymentsSection } from './sections';
import { BillingSection, NotificationsSection, TeamSection } from './upcoming';

export const SECTIONS = [
  { key: 'general', label: 'General', editable: true },
  { key: 'agent', label: 'AI agent', editable: true },
  { key: 'channels', label: 'Channels', editable: true },
  { key: 'payments', label: 'Payments', editable: true },
  { key: 'team', label: 'Team' },
  { key: 'billing', label: 'Billing' },
  { key: 'notifications', label: 'Notifications' },
];

const EMPTY_SECRETS = { wa: '', ig: '', paystack: '' };

export default function Settings() {
  const { section = 'general' } = useParams();
  const api = useApi();
  const business = useFetch('/business');
  const [baseline, setBaseline] = useState(null);
  const [form, setForm] = useState(null);
  const [secrets, setSecrets] = useState(EMPTY_SECRETS);
  const [saving, setSaving] = useState(false);
  const headingRef = usePageFocus();
  const current = SECTIONS.find((s) => s.key === section);
  useDocumentTitle(current ? `${current.label} · Settings` : 'Settings');

  // Take a working copy once the business loads (and again after each save).
  useEffect(() => {
    if (business.data && !baseline) {
      setBaseline(structuredClone(business.data));
      setForm(structuredClone(business.data));
    }
  }, [business.data, baseline]);

  const dirty = useMemo(() => Boolean(form && baseline) && (JSON.stringify(form) !== JSON.stringify(baseline) || Object.values(secrets).some(Boolean)), [form, baseline, secrets]);

  // Warn before closing or reloading the tab with unsaved changes.
  // (In-app navigation blocking needs a data router; this app uses <BrowserRouter>.)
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

  const save = async () => {
    setSaving(true);
    try {
      await api('/business', {
        method: 'PATCH',
        body: {
          name: form.name,
          agent: { ...form.agent, maxDiscountPercent: Number(form.agent.maxDiscountPercent) || 0 },
          channels: {
            whatsapp: { ...form.channels.whatsapp, ...(secrets.wa && { accessToken: secrets.wa }) },
            instagram: { ...form.channels.instagram, ...(secrets.ig && { accessToken: secrets.ig }) },
          },
          paystack: { callbackUrl: form.paystack?.callbackUrl, ...(secrets.paystack && { secretKey: secrets.paystack }) },
        },
      });
      const fresh = await api('/business');
      setBaseline(structuredClone(fresh));
      setForm(structuredClone(fresh));
      setSecrets(EMPTY_SECRETS);
      business.setData(fresh);
      toast.success('Settings saved');
    } catch (e) {
      toast.error(`Couldn't save settings. ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  const props = { form, set, secrets, setSecrets };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-bg">
      {/* Anchored to the left edge next to the sidebar, not floating in the middle of the screen. */}
      <div className="w-full max-w-5xl px-4 pt-8 sm:px-8 lg:px-12">
        <PageHeader title="Settings" description="Manage your business, AI agent, channels and payments." headingRef={headingRef} />
      </div>

      <div className="flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 pb-8 sm:px-8 md:flex-row md:gap-12 lg:px-12">
        {/* Section navigation: a vertical list on desktop, a scrolling row on phones. */}
        <nav aria-label="Settings sections" className="-mx-4 shrink-0 overflow-x-auto border-b border-border-subtle px-4 pb-2 md:mx-0 md:w-44 md:overflow-visible md:border-0 md:px-0 md:pb-0">
          <ul className="flex gap-1 md:sticky md:top-8 md:flex-col">
            {SECTIONS.map((s) => (
              <li key={s.key}>
                <NavLink
                  to={`/settings/${s.key}`}
                  className={({ isActive }) =>
                    `focus-ring flex h-8 items-center whitespace-nowrap rounded-md px-3 text-sm transition-colors duration-(--dur-fast) ${
                      isActive ? 'bg-surface-active font-medium text-primary' : 'text-secondary hover:bg-surface-active/60 hover:text-primary'
                    }`
                  }
                >
                  {s.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 max-w-2xl flex-1 space-y-6">
          {current.editable && !form ? (
            <SettingsSkeleton />
          ) : section === 'general' ? (
            <GeneralSection {...props} />
          ) : section === 'agent' ? (
            <AgentSection {...props} />
          ) : section === 'channels' ? (
            <ChannelsSection {...props} />
          ) : section === 'payments' ? (
            <PaymentsSection {...props} />
          ) : section === 'team' ? (
            <TeamSection />
          ) : section === 'billing' ? (
            <BillingSection plan={business.data?.plan} />
          ) : (
            <NotificationsSection />
          )}
        </div>
      </div>

      {/* Save bar — sticks to the bottom of the page while something has changed. */}
      {dirty && (
        <div className="pointer-events-none sticky bottom-0 z-20 flex justify-center px-4 pb-4 sm:pb-6">
          <div role="region" aria-label="Unsaved changes" className="pointer-events-auto flex w-full max-w-xl animate-pop-in items-center gap-3 rounded-xl border border-border bg-surface-raised py-2 pr-2 pl-4 shadow-lg">
            <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
            <span className="flex-1 text-sm font-medium">You have unsaved changes</span>
            <Button variant="tertiary" size="sm" onClick={discard} disabled={saving}>
              Discard
            </Button>
            <Button variant="primary" size="sm" onClick={save} loading={saving}>
              Save changes
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="space-y-6 rounded-xl border border-border bg-surface p-6 shadow-sm" role="status" aria-label="Loading settings">
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-9 max-w-lg" />
      <Skeleton className="h-9 max-w-lg" />
      <Skeleton className="h-24 max-w-lg" />
    </div>
  );
}
