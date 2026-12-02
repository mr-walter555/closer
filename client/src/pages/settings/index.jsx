import { useEffect, useMemo, useState } from 'react';
import { Navigate, NavLink, useParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { useApi } from '../../lib/api';
import { useFetch } from '../../lib/hooks';
import { Button, Skeleton } from '../../components/ui';
import { toast } from '../../components/Toast';
import { Button as ShadButton } from '@/components/shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/shadcn/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/shadcn/alert-dialog';
import { cn } from '@/lib/utils';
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

/**
 * Settings, shown as a modal over the current page (see Layout in App.jsx).
 * The URL is still /settings/:section, so links, bookmarks and Back keep working.
 * onClose is called once the close animation has finished.
 */
export default function Settings({ onClose }) {
  const { section = 'general' } = useParams();
  const api = useApi();
  const business = useFetch('/business');
  const [baseline, setBaseline] = useState(null);
  const [form, setForm] = useState(null);
  const [secrets, setSecrets] = useState(EMPTY_SECRETS);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(true);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const current = SECTIONS.find((s) => s.key === section);

  // Take a working copy once the business loads (and again after each save).
  useEffect(() => {
    if (business.data && !baseline) {
      setBaseline(structuredClone(business.data));
      setForm(structuredClone(business.data));
    }
  }, [business.data, baseline]);

  const dirty = useMemo(() => Boolean(form && baseline) && (JSON.stringify(form) !== JSON.stringify(baseline) || Object.values(secrets).some(Boolean)), [form, baseline, secrets]);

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

  // Esc, the ✕ button and clicking outside all land here. Unsaved edits ask first.
  const requestClose = () => (dirty ? setConfirmDiscard(true) : setOpen(false));

  const props = { form, set, secrets, setSecrets };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && requestClose()}>
      <DialogContent
        showCloseButton={false}
        // Fires after the exit animation. If we're unmounted by navigation instead, `open` is still true: skip.
        onCloseAutoFocus={(e) => {
          if (open) return;
          e.preventDefault();
          onClose();
        }}
        className={cn(
          'flex flex-col gap-0 overflow-hidden border-border bg-bg p-0',
          // Phones: full screen. Larger screens: a big centred panel.
          'h-dvh max-w-none rounded-none border-0',
          'sm:h-[min(760px,calc(100dvh-4rem))] sm:max-w-[calc(100%-4rem)] sm:rounded-xl sm:border lg:max-w-5xl'
        )}
      >
        {/* Header */}
        <div className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-5">
          <div className="min-w-0">
            <DialogTitle className="text-body-lg font-semibold tracking-tight">Settings</DialogTitle>
            <DialogDescription className="sr-only">Manage your business, AI agent, channels and payments.</DialogDescription>
          </div>
          <DialogClose asChild>
            <ShadButton variant="ghost" size="icon-sm" className="tap -mr-2 text-icon hover:text-primary" aria-label="Close settings">
              <X />
            </ShadButton>
          </DialogClose>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Section navigation: a vertical list on wider screens, a scrolling row on phones. */}
          <nav aria-label="Settings sections" className="shrink-0 overflow-x-auto border-b border-border bg-surface px-3 py-2 md:w-52 md:overflow-y-auto md:border-r md:border-b-0 md:py-3">
            <ul className="flex gap-1 md:flex-col">
              {SECTIONS.map((s) => (
                <li key={s.key}>
                  <NavLink
                    to={`/settings/${s.key}`}
                    replace // switching sections shouldn't stack history: Back/close returns to the page behind
                    className={({ isActive }) =>
                      cn(
                        'focus-ring flex h-8 items-center rounded-md px-3 text-sm whitespace-nowrap transition-colors duration-(--dur-fast)',
                        isActive ? 'bg-surface-active font-medium text-primary' : 'text-secondary hover:bg-surface-active/60 hover:text-primary'
                      )
                    }
                  >
                    {s.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          {/* Content */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-2xl space-y-6 p-4 sm:p-6">
              <h2 className="text-heading font-semibold tracking-tight">{current.label}</h2>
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
        </div>

        {/* Save bar — pinned to the bottom of the modal while something has changed. */}
        {dirty && (
          <div role="region" aria-label="Unsaved changes" className="flex shrink-0 animate-fade-in items-center gap-3 border-t border-border bg-surface pt-3 pr-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-5">
            <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
            <span className="flex-1 text-sm font-medium">You have unsaved changes</span>
            <Button variant="tertiary" size="sm" onClick={discard} disabled={saving}>
              Discard
            </Button>
            <Button variant="primary" size="sm" onClick={save} loading={saving}>
              Save changes
            </Button>
          </div>
        )}
      </DialogContent>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-body-lg">Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription className="text-tertiary">Your edits to settings haven't been saved. If you close now, they'll be lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                discard();
                setOpen(false);
              }}
            >
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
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
