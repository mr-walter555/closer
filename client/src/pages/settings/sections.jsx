import { useEffect, useState } from 'react';
import { Lock } from '@/lib/icons';
import { PLANS, PLANS_ARE_PLACEHOLDERS, TRIAL_DAYS, planById } from '../../lib/plans';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/shadcn/select';
import { Input } from '@/components/shadcn/input';
import { Button } from '@/components/shadcn/button';
import { Avatar, AvatarFallback } from '@/components/shadcn/avatar';
import { useSearchParams } from 'react-router-dom';
import { Send, Settings2, TriangleAlert } from 'lucide-react';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/shadcn/card';
import { API_URL, useApi } from '../../lib/api';
import { ConnectMeta, ConnectWhatsApp } from './connect';
import { money, useFetch } from '../../lib/hooks';
import { getThemeChoice, setThemeChoice } from '../../lib/theme';
import { Field, Modal, Segmented, Switch } from '../../components/ui';
import { ChannelLogo } from '../../components/ChannelBadge';
import { toast } from '../../components/Toast';
import { Badge } from '@/components/shadcn/badge';
import { cn } from '@/lib/utils';

import {
  SettingsRow,
  ConnectionBadge,
  SecretField,
  CopyField,
  LogoField,
  THEMES,
  CurrencySelect,
  TimeZonePicker,
  timeZones,
} from './parts';
export { SettingsCard, SettingsRow } from './parts';
export { AgentSection } from './AgentSection';

export function GeneralSection({ form, set }) {
  const [theme, setTheme] = useState(getThemeChoice);
  const choose = (key) => {
    setTheme(key);
    setThemeChoice(key);
  };
  const zones = timeZones();
  const tz = form.timezone || 'Africa/Lagos';

  return (
    <div>
      <SettingsRow title="Business" description="Your name and logo, as customers see them.">
        <div className="flex flex-col-reverse gap-6 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <Field label="Business name" hint="Shown on invoices, payment links and receipts." className="max-w-md">
              <Input
                value={form.name || ''}
                onChange={(e) => set('name', e.target.value)}
                placeholder="e.g. Ada's Closet"
                required
              />
            </Field>
          </div>
          <LogoField name={form.name} logo={form.logo} onChange={(v) => set('logo', v)} />
        </div>
      </SettingsRow>

      <SettingsRow title="Region" description="Prices and times in your local format.">
        <div className="grid gap-4 md:grid-cols-[18rem_18rem]">
          <Field label="Currency" hint="Product prices aren't converted.">
            <CurrencySelect value={form.currency || 'NGN'} onChange={(v) => set('currency', v)} />
          </Field>
          <Field label="Time zone" hint="Used for reports and Ada's opening hours.">
            <TimeZonePicker value={tz} zones={zones} onChange={(v) => set('timezone', v)} />
          </Field>
        </div>
      </SettingsRow>

      <SettingsRow title="Appearance" description="How Closer looks for you. Only changes your view.">
        <Segmented label="Theme" value={theme} onChange={choose} options={THEMES} />
      </SettingsRow>

      <SettingsRow
        title="Money Brief on WhatsApp"
        description="Get the morning brief as a WhatsApp message from your business number."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Your WhatsApp number" hint="International format, e.g. +234 801 234 5678.">
            <Input
              value={form.ownerWhatsApp || ''}
              onChange={(e) => set('ownerWhatsApp', e.target.value)}
              placeholder="+234 801 234 5678"
              inputMode="tel"
            />
          </Field>
          <Field
            label="Template name"
            hint="An approved template in your WhatsApp account. Leave blank for the default (money_brief)."
          >
            <Input
              value={form.briefTemplateName || ''}
              onChange={(e) => set('briefTemplateName', e.target.value)}
              placeholder="money_brief"
            />
          </Field>
        </div>
      </SettingsRow>
    </div>
  );
}

/* ── AI agent ─────────────────────────────────────────────────────── */

/* ── Channels ─────────────────────────────────────────────────────── */

/** "3 minutes ago", "2 hours ago", "yesterday", "4 Dec". */
function ago(date) {
  if (!date) return '—';
  const m = Math.floor((Date.now() - new Date(date).getTime()) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  if (h < 48) return 'Yesterday';
  return new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const QUALITY = {
  high: { label: 'High quality', dot: 'bg-success' },
  medium: { label: 'Medium quality', dot: 'bg-warning' },
  low: { label: 'Low quality', dot: 'bg-danger' },
};

/**
 * One channel's connection, shown as a compact card inside its settings row (a connection is a
 * "thing", so it gets a card; the row's left side already names the channel).
 * Logo tile, status + subline, and (when connected) the "{agent} replies here" switch.
 */
function ChannelCard({ channel, logo, name, connected, subline, agentName, enabled, onToggle, children }) {
  return (
    <Card padding="none" aria-label={`${name} connection`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
        {logo || <ChannelLogo channel={channel} size={44} tile />}
        <div className="min-w-0 flex-1">
          <ConnectionBadge on={connected} />
          <p className="mt-1 truncate text-meta font-medium text-primary">{subline}</p>
        </div>
        {connected && onToggle && (
          <Switch checked={Boolean(enabled)} onChange={onToggle} label={`${agentName} replies here`} />
        )}
      </div>
      {children}
    </Card>
  );
}

export function ChannelsSection({ form, set, setAndSave, secrets, setSecrets, agentName, applyBusiness }) {
  const api = useApi();
  const wa = form.channels?.whatsapp || {};
  const ig = form.channels?.instagram || {};
  const fb = form.channels?.messenger || {};
  const tt = form.channels?.tiktok || {};
  const [manage, setManage] = useState(null); // dev-only: enter IDs and tokens by hand
  const [connect, setConnect] = useState(null); // 'whatsapp' | 'messenger' | 'instagram': Meta connect window
  const [pin, setPin] = useState(null);
  const [working, setWorking] = useState(null); // channel being disconnected
  const convs = useFetch('/conversations');
  const lastOn = (ch) =>
    (convs.data || [])
      .filter((c) => c.channel === ch)
      .map((c) => c.lastMessageAt)
      .sort()
      .at(-1);

  const waOn = wa.status === 'connected' || (Boolean(wa.hasToken) && !wa.status);
  const waStuck = wa.status === 'needs_attention';
  const igOn = Boolean(ig.hasToken);
  const igBlocked = igOn && ig.status === 'messages_blocked';
  const fbOn = Boolean(fb.hasToken);
  const ttReauth = Boolean(tt.hasToken) && tt.status === 'needs_reauth';
  const ttOn = Boolean(tt.hasToken) && !ttReauth;
  const quality = QUALITY[wa.quality] || null;

  // TikTok's login is a full-page redirect; it comes back here with ?tiktok=connected|error|cancelled.
  const [params, setParams] = useSearchParams();
  const ttResult = params.get('tiktok');
  useEffect(() => {
    if (!ttResult) return;
    const message = params.get('message');
    if (ttResult === 'connected') toast.success(`TikTok connected. ${agentName} will answer your DMs.`);
    else if (ttResult === 'error') toast.error(`Couldn't connect TikTok. ${message || 'Please try again.'}`);
    if (ttResult === 'connected')
      api('/business')
        .then(applyBusiness)
        .catch(() => {});
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per return from TikTok
  }, [ttResult]);

  const connectTikTok = async () => {
    setWorking('tiktok');
    try {
      const r = await api('/channels/tiktok/start', { method: 'POST' });
      if (r.url) return window.location.assign(r.url); // off to TikTok's login page
      applyBusiness(r.business); // demo mode connects straight away
      toast.success(`TikTok connected. ${agentName} will answer your DMs.`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setWorking(null);
    }
  };
  // Only the older Instagram-login tokens expire (60 days); Page tokens from Facebook Login don't.
  const igDays =
    ig.connectedVia === 'instagram_login' && ig.tokenExpiresAt
      ? Math.ceil((new Date(ig.tokenExpiresAt) - Date.now()) / 86400000)
      : null;
  const igDue = igOn && igDays !== null && igDays <= 45;
  const igBy = ig.tokenExpiresAt
    ? new Date(ig.tokenExpiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
    : '';

  const toggle = (ch, label) => (v) =>
    setAndSave(`channels.${ch}.enabled`, v).then(() =>
      toast.success(v ? `${agentName} is replying on ${label}` : `${agentName} stopped replying on ${label}`)
    );

  const disconnect = async (ch, label) => {
    if (!window.confirm(`Disconnect ${label}? ${agentName} will stop replying there until you connect it again.`))
      return;
    setWorking(ch);
    try {
      applyBusiness(await api(`/channels/${ch}/disconnect`, { method: 'POST' }));
      if (ch === 'whatsapp') setPin(null);
      toast.success(`${label} disconnected`);
    } catch (e) {
      toast.error(`Couldn't disconnect ${label}. ${e.message}`);
    } finally {
      setWorking(null);
    }
  };

  const showPin = async () => {
    try {
      setPin((await api('/channels/whatsapp/pin')).pin || 'Not set by Closer');
    } catch (e) {
      toast.error(e.message);
    }
  };

  const recheckInstagram = async () => {
    try {
      const fresh = await api('/channels/instagram/check', { method: 'POST' });
      applyBusiness(fresh);
      if (fresh.channels.instagram.status === 'connected') toast.success('Instagram messages are coming through');
      else toast.error('Still blocked. Turn on Allow access to messages in the Instagram app, then check again.');
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div>
      {/* ── WhatsApp Business ── */}
      <SettingsRow
        title="WhatsApp Business"
        description={`Your main sales line. ${agentName} answers chats on your business number.`}
      >
        <ChannelCard
          channel="whatsapp"
          name="WhatsApp Business"
          connected={waOn}
          agentName={agentName}
          enabled={wa.enabled}
          onToggle={toggle('whatsapp', 'WhatsApp')}
          subline={
            waOn ? `${wa.displayPhone || 'Number connected'} · Shows as “${form.name}”` : 'No number connected yet'
          }
        >
          {waOn && (
            <dl className="grid grid-cols-1 border-t border-border sm:grid-cols-3">
              <Stat label="Number health">
                {quality ? (
                  <span className="flex items-center gap-1.5">
                    <span className={cn('size-2 rounded-full', quality.dot)} aria-hidden="true" />
                    {quality.label}
                  </span>
                ) : (
                  '—'
                )}
              </Stat>
              <Stat label="Daily limit">
                {wa.dailyLimit ? `${wa.dailyLimit.toLocaleString('en-NG')} new chats` : '—'}
              </Stat>
              <Stat label="Last message">{ago(lastOn('whatsapp'))}</Stat>
            </dl>
          )}
          {waStuck && (
            <div className="flex flex-wrap items-center gap-3 border-t border-warning-border bg-warning-subtle px-5 py-3">
              <TriangleAlert size={16} className="shrink-0 text-warning" aria-hidden="true" />
              <p className="min-w-0 flex-1 text-meta text-primary">
                {wa.lastError?.message || 'One setup step needs you before customers can message this number.'}
              </p>
              <button type="button" className="btn-secondary btn-sm" onClick={() => setConnect('whatsapp')}>
                Finish setup
              </button>
            </div>
          )}
          {waOn && pin && (
            <p className="border-t border-border px-5 py-3 text-meta text-secondary">
              Two-step verification PIN: <strong className="font-semibold text-primary tabular-nums">{pin}</strong>.
              Keep it somewhere safe; Meta asks for it if the number is moved.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
            {waOn ? (
              <>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setConnect('whatsapp')}>
                  <Send size={14} aria-hidden="true" /> Send test
                </button>
                <button type="button" className="btn-secondary btn-sm" onClick={pin ? () => setPin(null) : showPin}>
                  <Settings2 size={14} aria-hidden="true" /> {pin ? 'Hide PIN' : 'Show PIN'}
                </button>
                <button
                  type="button"
                  className="btn-tertiary btn-sm ml-auto text-danger-text hover:text-danger-text"
                  onClick={() => disconnect('whatsapp', 'WhatsApp')}
                  disabled={working === 'whatsapp'}
                >
                  Disconnect
                </button>
              </>
            ) : waStuck ? (
              <button
                type="button"
                className="btn-tertiary btn-sm text-danger-text hover:text-danger-text"
                onClick={() => disconnect('whatsapp', 'WhatsApp')}
                disabled={working === 'whatsapp'}
              >
                Cancel connection
              </button>
            ) : (
              <>
                <button type="button" className="btn-primary btn-sm" onClick={() => setConnect('whatsapp')}>
                  Connect WhatsApp
                </button>
                {import.meta.env.DEV && (
                  <button type="button" className="btn-tertiary btn-sm ml-auto" onClick={() => setManage('whatsapp')}>
                    Enter IDs by hand (dev)
                  </button>
                )}
              </>
            )}
          </div>
        </ChannelCard>
      </SettingsRow>

      {/* ── Instagram ── */}
      <SettingsRow title="Instagram" description={`${agentName} answers DMs, story replies and comments.`}>
        <ChannelCard
          channel="instagram"
          name="Instagram"
          connected={igOn}
          agentName={agentName}
          enabled={ig.enabled}
          onToggle={toggle('instagram', 'Instagram')}
          subline={igOn ? `@${ig.username || 'account'}` : 'No account connected yet'}
        >
          {igBlocked && (
            <div className="flex flex-wrap items-center gap-3 border-t border-warning-border bg-warning-subtle px-5 py-3">
              <TriangleAlert size={16} className="shrink-0 text-warning" aria-hidden="true" />
              <p className="min-w-0 flex-1 text-meta text-primary">
                Instagram is blocking messages. In the Instagram app, turn on{' '}
                <strong className="font-semibold">Allow access to messages</strong> (Settings › Messages and story
                replies › Message controls › Connected tools).
              </p>
              <button type="button" className="btn-secondary btn-sm" onClick={recheckInstagram}>
                Check again
              </button>
            </div>
          )}
          {igDue && (
            <div className="flex flex-wrap items-center gap-3 border-t border-warning-border bg-warning-subtle px-5 py-3">
              <TriangleAlert size={16} className="shrink-0 text-warning" aria-hidden="true" />
              <p className="min-w-0 flex-1 text-meta text-primary">
                This older Instagram connection expires on <strong className="font-semibold">{igBy}</strong>. Reconnect
                through Facebook so {agentName} doesn’t stop replying.
              </p>
              <button type="button" className="btn-secondary btn-sm" onClick={() => setConnect('instagram')}>
                Reconnect now
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
            {igOn ? (
              <button
                type="button"
                className="btn-tertiary btn-sm ml-auto text-danger-text hover:text-danger-text"
                onClick={() => disconnect('instagram', 'Instagram')}
                disabled={working === 'instagram'}
              >
                Disconnect
              </button>
            ) : (
              <>
                <button type="button" className="btn-primary btn-sm" onClick={() => setConnect('instagram')}>
                  Connect Instagram
                </button>
                {import.meta.env.DEV && (
                  <button type="button" className="btn-tertiary btn-sm ml-auto" onClick={() => setManage('instagram')}>
                    Enter IDs by hand (dev)
                  </button>
                )}
              </>
            )}
          </div>
        </ChannelCard>
      </SettingsRow>

      {/* ── TikTok ── */}
      <SettingsRow title="TikTok" description={`${agentName} answers TikTok DMs. Takes about 2 minutes to set up.`}>
        <ChannelCard
          channel="tiktok"
          name="TikTok"
          connected={ttOn}
          agentName={agentName}
          enabled={tt.enabled}
          onToggle={toggle('tiktok', 'TikTok')}
          subline={
            tt.hasToken
              ? `${tt.username ? `@${tt.username}` : tt.displayName || 'TikTok account'} · TikTok Business account`
              : 'No account connected yet'
          }
        >
          {ttReauth && (
            <div className="flex flex-wrap items-center gap-3 border-t border-warning-border bg-warning-subtle px-5 py-3">
              <TriangleAlert size={16} className="shrink-0 text-warning" aria-hidden="true" />
              <p className="min-w-0 flex-1 text-meta text-primary">
                TikTok asks you to log in again. Until you do, {agentName} can’t reply to TikTok DMs.
              </p>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={connectTikTok}
                disabled={working === 'tiktok'}
              >
                Reconnect
              </button>
            </div>
          )}
          {tt.hasToken ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
              <span className="text-meta text-secondary">Last message: {ago(lastOn('tiktok'))}</span>
              <button
                type="button"
                className="btn-tertiary btn-sm ml-auto text-danger-text hover:text-danger-text"
                onClick={() => disconnect('tiktok', 'TikTok')}
                disabled={working === 'tiktok'}
              >
                Disconnect
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-4 border-t border-border px-5 py-4 sm:flex-row sm:items-center">
              <button
                type="button"
                className="btn-primary btn-sm shrink-0"
                onClick={connectTikTok}
                disabled={working === 'tiktok'}
              >
                Connect TikTok
              </button>
              <ol className="flex flex-1 flex-wrap gap-x-5 gap-y-2">
                {['Log in to TikTok', 'Allow messages', 'Say hello'].map((step, i) => (
                  <li key={step} className="flex items-center gap-2 text-meta text-secondary">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent-subtle text-caption font-semibold text-primary tabular-nums">
                      {i + 1}
                    </span>
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </ChannelCard>
      </SettingsRow>

      {/* ── Facebook Messenger ── */}
      <SettingsRow title="Facebook Messenger" description={`${agentName} answers messages to your Facebook Page.`}>
        <ChannelCard
          channel="messenger"
          name="Facebook Messenger"
          connected={fbOn}
          agentName={agentName}
          enabled={fb.enabled}
          onToggle={toggle('messenger', 'Messenger')}
          subline={fbOn ? `${fb.pageName || 'Facebook Page'} · Facebook Page` : 'No Page connected yet'}
        >
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
            {fbOn ? (
              <>
                <span className="text-meta text-secondary">Last message: {ago(lastOn('messenger'))}</span>
                <button
                  type="button"
                  className="btn-tertiary btn-sm ml-auto text-danger-text hover:text-danger-text"
                  onClick={() => disconnect('messenger', 'Messenger')}
                  disabled={working === 'messenger'}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button type="button" className="btn-primary btn-sm" onClick={() => setConnect('messenger')}>
                Connect Messenger
              </button>
            )}
          </div>
        </ChannelCard>
      </SettingsRow>

      {connect === 'whatsapp' && (
        <ConnectWhatsApp
          business={form}
          agentName={agentName}
          onClose={() => setConnect(null)}
          onChange={applyBusiness}
        />
      )}
      {(connect === 'messenger' || connect === 'instagram') && (
        <ConnectMeta
          business={form}
          agentName={agentName}
          focus={connect}
          onClose={() => setConnect(null)}
          onChange={applyBusiness}
        />
      )}

      {manage && (
        <Modal
          title={manage === 'whatsapp' ? 'WhatsApp IDs by hand (dev)' : 'Instagram IDs by hand (dev)'}
          onClose={() => setManage(null)}
          width="max-w-lg"
          footer={
            <button type="button" className="btn-primary btn-sm ml-auto" onClick={() => setManage(null)}>
              Done
            </button>
          }
        >
          {manage === 'whatsapp' ? (
            <div className="space-y-4">
              <CopyField
                label="Callback URL"
                value={`${API_URL}/webhooks/meta`}
                hint="Paste in Meta → WhatsApp → Configuration → Webhook."
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Phone number ID">
                  <Input
                    value={wa.phoneNumberId || ''}
                    onChange={(e) => set('channels.whatsapp.phoneNumberId', e.target.value)}
                    placeholder="e.g. 109876543210"
                  />
                </Field>
                <Field label="Business account ID">
                  <Input
                    value={wa.businessAccountId || ''}
                    onChange={(e) => set('channels.whatsapp.businessAccountId', e.target.value)}
                    placeholder="e.g. 204060801234"
                  />
                </Field>
              </div>
              <Field label="Display phone number">
                <Input
                  value={wa.displayPhone || ''}
                  onChange={(e) => set('channels.whatsapp.displayPhone', e.target.value)}
                  placeholder="+234 801 234 5678"
                />
              </Field>
              <SecretField
                label="System user access token"
                saved={wa.hasToken}
                value={secrets.wa}
                onChange={(v) => setSecrets({ ...secrets, wa: v })}
              />
              <p className="text-caption text-tertiary">Save your changes from the Settings page to apply them.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Instagram account ID">
                  <Input
                    value={ig.igUserId || ''}
                    onChange={(e) => set('channels.instagram.igUserId', e.target.value)}
                    placeholder="e.g. 17841400000000"
                  />
                </Field>
                <Field label="Username">
                  <Input
                    value={ig.username || ''}
                    onChange={(e) => set('channels.instagram.username', e.target.value)}
                    placeholder="yourbusiness"
                  />
                </Field>
              </div>
              <SecretField
                label="New access token"
                saved={ig.hasToken}
                value={secrets.ig}
                onChange={(v) => setSecrets({ ...secrets, ig: v })}
              />
              <p className="text-caption text-tertiary">Save your changes from the Settings page to apply them.</p>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function Stat({ label, children }) {
  return (
    <div className="border-b border-border px-5 py-3 last:border-b-0 sm:border-r sm:border-b-0 sm:last:border-r-0">
      <dt className="text-caption text-tertiary">{label}</dt>
      <dd className="mt-0.5 text-meta font-medium text-primary">{children}</dd>
    </div>
  );
}

/* ── Payments ─────────────────────────────────────────────────────── */

// Common Nigerian banks and fintechs. A saved bank that isn't listed still shows (see BankSelect).
const BANKS = [
  'Access Bank',
  'Ecobank',
  'Fidelity Bank',
  'First Bank',
  'FCMB',
  'GTBank',
  'Kuda',
  'Moniepoint',
  'OPay',
  'PalmPay',
  'Polaris Bank',
  'Stanbic IBTC',
  'Sterling Bank',
  'UBA',
  'Union Bank',
  'Wema Bank',
  'Zenith Bank',
];

function BankSelect({ id, value, onChange, ...aria }) {
  const options = value && !BANKS.includes(value) ? [value, ...BANKS] : BANKS;
  return (
    <Select value={value || undefined} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full" {...aria}>
        <SelectValue placeholder="Choose a bank" />
      </SelectTrigger>
      <SelectContent position="popper" className="max-h-72 w-(--radix-select-trigger-width)">
        {options.map((b) => (
          <SelectItem key={b} value={b} className="focus:bg-surface-active">
            {b}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function PaymentsSection({ form, set, secrets, setSecrets }) {
  const bt = form.bankTransfer || {};
  const digits = (bt.accountNumber || '').replace(/\D/g, '');
  const numberError = digits && digits.length !== 10 ? 'Nigerian account numbers have 10 digits.' : undefined;
  const hasKey = Boolean(form.paystack?.hasKey);

  return (
    <div>
      {/* ── Bank transfer: preferred, no fees ── */}
      <SettingsRow
        title={
          <span className="flex items-center gap-2">
            Bank transfer
            <Badge variant="outline" className="border-success-border bg-success-subtle text-success-text">
              Preferred
            </Badge>
          </span>
        }
        description="Ada sends these details when a customer wants to pay by transfer. No fees. You confirm transfers yourself in Orders."
      >
        <div className="w-full max-w-md min-w-0 space-y-4">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
            <Field label="Bank">
              <BankSelect value={bt.bankName} onChange={(v) => set('bankTransfer.bankName', v)} />
            </Field>
            <Field label="Account number" error={numberError}>
              <Input
                inputMode="numeric"
                autoComplete="off"
                maxLength={10}
                placeholder="0123456789"
                value={digits}
                onChange={(e) => set('bankTransfer.accountNumber', e.target.value.replace(/\D/g, '').slice(0, 10))}
                className="tabular-nums"
              />
            </Field>
          </div>
          <Field
            label="Account name"
            hint="Type it exactly as your bank shows it, so customers know they're paying the right business."
          >
            <Input
              autoComplete="off"
              placeholder="As it appears at the bank"
              value={bt.accountName || ''}
              onChange={(e) => set('bankTransfer.accountName', e.target.value)}
            />
          </Field>
        </div>
      </SettingsRow>

      {/* ── Paystack: cards, USSD and bank via payment links ── */}
      <SettingsRow
        title={
          <span className="flex items-center gap-2">
            Paystack
            <ConnectionBadge on={hasKey} />
          </span>
        }
        description="Card, USSD and bank payments through payment links. Paystack charges its usual fees."
      >
        <SecretField
          label="Secret key"
          saved={hasKey}
          value={secrets.paystack}
          onChange={(v) => setSecrets((s) => ({ ...s, paystack: v }))}
          placeholder="sk_live_…"
          className="max-w-md"
        />
        <div className="max-w-xl">
          <CopyField
            label="Webhook URL"
            value={`${API_URL}/webhooks/paystack`}
            hint="Paste in Paystack → Settings → API Keys & Webhooks, so paid orders update on their own."
          />
        </div>
      </SettingsRow>
    </div>
  );
}

/* ── Plan & billing ───────────────────────────────────────────────── */

/** No billing on the server yet: shows the plan from the business and the price list, read-only. */
export function BillingSection({ form }) {
  const plan = form.plan;
  const current = plan ? planById(plan.id) : null;
  const trialing = plan?.status === 'trialing';
  const daysLeft =
    trialing && plan.trialEndsAt ? Math.max(0, Math.ceil((new Date(plan.trialEndsAt) - Date.now()) / 86400000)) : null;

  return (
    <div>
      <SettingsRow title="Your plan" description="What you're on now. Paying for a plan isn't available in Closer yet.">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-title font-bold text-primary">
            {current ? `${current.name}${trialing ? ' trial' : ''}` : 'No plan yet'}
          </p>
          {daysLeft != null && (
            <Badge variant="outline" className="border-warning-border bg-warning-subtle text-warning-text">
              {daysLeft === 1 ? '1 day left' : `${daysLeft} days left`}
            </Badge>
          )}
        </div>
        <p className="text-body text-secondary">
          {trialing
            ? `Your free ${TRIAL_DAYS}-day trial includes everything in ${current?.name || 'the plan'}.`
            : current
              ? `${money(current.priceMonthly)} a month.`
              : 'Pick a plan below.'}
        </p>
      </SettingsRow>

      <SettingsRow
        title="Plans"
        description={
          PLANS_ARE_PLACEHOLDERS ? 'Monthly prices in naira. Placeholders until launch.' : 'Monthly prices in naira.'
        }
      >
        <ul className="grid gap-4 md:grid-cols-3">
          {PLANS.map((p) => {
            const isCurrent = p.id === plan?.id;
            return (
              <li key={p.id}>
                <Card
                  padding="lg"
                  className={cn('flex h-full flex-col', isCurrent && 'border-accent ring-1 ring-accent')}
                >
                  <CardHeader className="items-center">
                    <CardTitle as="h4" className="text-body-lg">
                      {p.name}
                    </CardTitle>
                    {isCurrent && (
                      <CardAction>
                        <Badge variant="outline">Current</Badge>
                      </CardAction>
                    )}
                  </CardHeader>
                  <CardContent className="mt-2 flex flex-1 flex-col gap-4">
                    <p>
                      <span className="text-heading font-bold tracking-tight text-primary tabular-nums">
                        {money(p.priceMonthly)}
                      </span>
                      <span className="text-meta text-tertiary"> / month</span>
                    </p>
                    <ul className="space-y-1.5 text-meta text-secondary">
                      <li>{p.seats} team members</li>
                      <li>{p.conversations.toLocaleString()} conversations a month</li>
                      <li>{p.aiReplies.toLocaleString()} AI replies a month</li>
                    </ul>
                    <Button
                      type="button"
                      variant={isCurrent ? 'outline' : 'default'}
                      disabled
                      className="mt-auto w-full"
                    >
                      {isCurrent ? 'Your plan' : `Choose ${p.name}`}
                    </Button>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      </SettingsRow>

      <SettingsRow title="Invoices" description="Receipts for each payment.">
        <p className="text-body text-tertiary">No invoices yet. They'll appear here once billing is set up.</p>
      </SettingsRow>
    </div>
  );
}

/* ── Profile & security ───────────────────────────────────────────── */

/** Read-only for now: sign-in, passwords and account deletion have no server support yet. */
export function ProfileSection() {
  const me = useFetch('/me');
  const user = me.data?.user || {};
  const initials =
    (user.name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || '?';

  return (
    <div>
      <SettingsRow title="Profile" description="Your account details. Editing them isn't available yet.">
        <div className="flex flex-col-reverse gap-6 sm:flex-row sm:items-start">
          <div className="w-full max-w-md min-w-0 space-y-4">
            {/* Read-only: a faint fill so they don't look editable on the white page. */}
            <Field label="Name">
              <Input value={user.name || ''} readOnly className="bg-surface-sunken text-secondary" />
            </Field>
            <Field label="Email" hint="You sign in with this email.">
              <Input type="email" value={user.email || ''} readOnly className="bg-surface-sunken text-secondary" />
            </Field>
          </div>
          <Avatar className="size-36 self-center sm:self-start">
            <AvatarFallback className="bg-accent text-[2.5rem] font-bold text-on-accent" aria-hidden="true">
              {initials}
            </AvatarFallback>
          </Avatar>
        </div>
      </SettingsRow>

      <SettingsRow title="Sign-in & security" description="Password, two-step verification and signed-in devices.">
        <p className="flex items-start gap-2 text-body text-secondary">
          <Lock size={16} className="mt-0.5 shrink-0 text-icon" aria-hidden="true" />
          These will be managed here once sign-in is switched on.
        </p>
      </SettingsRow>

      <SettingsRow title="Delete account" description="Removes your business, chats, orders and customers for good.">
        <div className="flex flex-wrap items-center gap-4">
          <Button type="button" variant="outline" disabled className="border-danger-border text-danger-text">
            Delete account
          </Button>
          <p className="text-meta text-tertiary">Not available yet. Contact support to close your account.</p>
        </div>
      </SettingsRow>
    </div>
  );
}
