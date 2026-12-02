import { useId, useState } from 'react';
import { Copy, Monitor, Moon, Sun } from 'lucide-react';
import { API_URL } from '../../lib/api';
import { getThemeChoice, setThemeChoice } from '../../lib/theme';
import { Field, Segmented, Switch } from '../../components/ui';
import { ChannelLogo } from '../../components/ChannelBadge';
import { toast } from '../../components/Toast';
import { Badge } from '@/components/shadcn/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/shadcn/card';
import { cn } from '@/lib/utils';

/* ── Building blocks ──────────────────────────────────────────────── */

/** A settings group: a shadcn Card with title and description, then fields. */
export function SettingsCard({ title, description, aside, children }) {
  return (
    <Card className="gap-6 border-border">
      <CardHeader className="px-5 sm:px-6">
        <CardTitle className="text-body-lg">
          <h2>{title}</h2>
        </CardTitle>
        {description && <CardDescription className="text-body text-tertiary">{description}</CardDescription>}
        {aside && <CardAction>{aside}</CardAction>}
      </CardHeader>
      <CardContent className="px-5 sm:px-6">
        <div className="max-w-lg space-y-6">{children}</div>
      </CardContent>
    </Card>
  );
}

function ConnectionBadge({ on }) {
  return (
    <Badge variant="outline" className={cn('gap-1.5', on ? 'border-success-border bg-success-subtle text-success-text' : 'text-tertiary')}>
      <span className={cn('size-1.5 rounded-full', on ? 'bg-success' : 'bg-icon-muted')} aria-hidden="true" />
      {on ? 'Connected' : 'Not connected'}
    </Badge>
  );
}

/** Write-only secret: never shown back, only replaced. */
function SecretField({ label, saved, value, onChange, hint }) {
  return (
    <Field label={label} hint={saved ? 'Saved. Leave blank to keep the current one.' : hint}>
      <input className="input font-mono" type="password" autoComplete="off" spellCheck={false} placeholder={saved ? '••••••••••••' : 'Paste it here'} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

function CopyField({ label, value, hint }) {
  const id = useId();
  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => toast.success(`${label} copied`),
      () => toast.error("Couldn't copy. Your browser blocked clipboard access.")
    );
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="field-shell flex h-9 items-center gap-2 pl-3 pr-1">
        <input id={id} readOnly value={value} aria-describedby={hint ? `${id}-hint` : undefined} className="min-w-0 flex-1 bg-transparent font-mono text-meta text-primary outline-none" onFocus={(e) => e.target.select()} />
        <button type="button" onClick={copy} className="icon-btn-sm" aria-label={`Copy ${label}`}>
          <Copy size={14} />
        </button>
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-2 text-meta text-tertiary">
          {hint}
        </p>
      )}
    </div>
  );
}

/* ── General ──────────────────────────────────────────────────────── */

const THEMES = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

export function GeneralSection({ form, set }) {
  const [theme, setTheme] = useState(getThemeChoice);
  const choose = (key) => {
    setTheme(key);
    setThemeChoice(key);
  };

  return (
    <>
      <SettingsCard title="Business" description="How your business appears to your team and customers.">
        <Field label="Business name">
          <input className="input" value={form.name || ''} onChange={(e) => set('name', e.target.value)} required />
        </Field>
      </SettingsCard>

      <SettingsCard title="Appearance" description="Applies to this browser only and saves straight away.">
        <Segmented label="Theme" value={theme} onChange={choose} options={THEMES} />
      </SettingsCard>
    </>
  );
}

/* ── AI agent ─────────────────────────────────────────────────────── */

export function AgentSection({ form, set }) {
  const a = form.agent || {};
  return (
    <>
      <SettingsCard title="Status" description="Turn the AI off to answer every chat yourselves.">
        <Switch
          checked={Boolean(a.enabled)}
          onChange={(v) => set('agent.enabled', v)}
          label="AI replies automatically"
          description={a.enabled ? `${a.displayName || 'The AI'} answers new messages and hands off to your team when needed.` : 'Paused. New messages wait for your team.'}
        />
      </SettingsCard>

      <SettingsCard title="Identity" description="What customers see when the AI replies.">
        <Field label="Agent name" hint="Shown to your team in the inbox and used by the AI when it introduces itself.">
          <input className="input" value={a.displayName || ''} onChange={(e) => set('agent.displayName', e.target.value)} placeholder="e.g. Ada" />
        </Field>
        <Field label="Personality" hint="Tone and style, in a sentence or two.">
          <textarea className="input resize-y" rows={3} value={a.persona || ''} onChange={(e) => set('agent.persona', e.target.value)} placeholder="Warm, upbeat and helpful. Never pushy." />
        </Field>
      </SettingsCard>

      <SettingsCard title="Rules" description="The AI follows these exactly. Be specific about prices, delivery and refunds.">
        <Field label="Business rules">
          <textarea
            className="input resize-y"
            rows={7}
            value={a.instructions || ''}
            onChange={(e) => set('agent.instructions', e.target.value)}
            placeholder={'Delivery: Lagos 1–2 days (₦3,000), other states 3–5 days (₦5,000).\nNo refunds on sale items. Exchanges within 7 days.\nOpening hours: Mon–Sat 9am–6pm.'}
          />
        </Field>
        <Field label="Maximum discount the AI can offer (%)" hint="Use 0 to never offer discounts.">
          <input type="number" min={0} max={100} inputMode="numeric" className="input w-32 tabular-nums" value={a.maxDiscountPercent ?? 0} onChange={(e) => set('agent.maxDiscountPercent', e.target.value)} />
        </Field>
        <Field label="Hand the chat to your team when a customer says" hint="Separate words with commas, e.g. refund, manager, complaint.">
          <input
            className="input"
            value={(a.handoffKeywords || []).join(', ')}
            onChange={(e) =>
              set(
                'agent.handoffKeywords',
                e.target.value.split(',').map((s) => s.trimStart())
              )
            }
            onBlur={(e) => set('agent.handoffKeywords', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))}
          />
        </Field>
      </SettingsCard>
    </>
  );
}

/* ── Channels ─────────────────────────────────────────────────────── */

export function ChannelsSection({ form, set, secrets, setSecrets }) {
  const wa = form.channels?.whatsapp || {};
  const ig = form.channels?.instagram || {};
  return (
    <>
      <SettingsCard title="Webhook" description="Paste this into your Meta app dashboard for both WhatsApp and Instagram.">
        <CopyField label="Callback URL" value={`${API_URL}/webhooks/meta`} hint="Use the verify token set in your server's META_VERIFY_TOKEN." />
      </SettingsCard>

      <SettingsCard
        title={
          <span className="flex items-center gap-2">
            <ChannelLogo channel="whatsapp" size={18} /> WhatsApp
          </span>
        }
        description="WhatsApp Cloud API through your Meta Business account."
        aside={<ConnectionBadge on={wa.enabled && wa.hasToken} />}
      >
        <Switch checked={Boolean(wa.enabled)} onChange={(v) => set('channels.whatsapp.enabled', v)} label="Receive and reply on WhatsApp" />
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label="Phone number ID">
            <input className="input font-mono" value={wa.phoneNumberId || ''} onChange={(e) => set('channels.whatsapp.phoneNumberId', e.target.value)} />
          </Field>
          <Field label="Business account ID">
            <input className="input font-mono" value={wa.businessAccountId || ''} onChange={(e) => set('channels.whatsapp.businessAccountId', e.target.value)} />
          </Field>
        </div>
        <Field label="Display phone number" hint="The number customers message, as they see it.">
          <input className="input" value={wa.displayPhone || ''} onChange={(e) => set('channels.whatsapp.displayPhone', e.target.value)} placeholder="+234 801 234 5678" />
        </Field>
        <SecretField label="System user access token" saved={wa.hasToken} value={secrets.wa} onChange={(v) => setSecrets({ ...secrets, wa: v })} hint="From Meta Business Settings → System users." />
      </SettingsCard>

      <SettingsCard
        title={
          <span className="flex items-center gap-2">
            <ChannelLogo channel="instagram" size={18} /> Instagram
          </span>
        }
        description="Instagram direct messages through Instagram Login."
        aside={<ConnectionBadge on={ig.enabled && ig.hasToken} />}
      >
        <Switch checked={Boolean(ig.enabled)} onChange={(v) => set('channels.instagram.enabled', v)} label="Receive and reply on Instagram" />
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label="Instagram account ID">
            <input className="input font-mono" value={ig.igUserId || ''} onChange={(e) => set('channels.instagram.igUserId', e.target.value)} />
          </Field>
          <Field label="Username">
            <input className="input" value={ig.username || ''} onChange={(e) => set('channels.instagram.username', e.target.value)} placeholder="yourbusiness" />
          </Field>
        </div>
        <SecretField label="Access token" saved={ig.hasToken} value={secrets.ig} onChange={(v) => setSecrets({ ...secrets, ig: v })} />
      </SettingsCard>
    </>
  );
}

/* ── Payments ─────────────────────────────────────────────────────── */

export function PaymentsSection({ form, set, secrets, setSecrets }) {
  const p = form.paystack || {};
  return (
    <>
      <SettingsCard title="Paystack" description="Payment links are created with your Paystack account. Money goes straight to you." aside={<ConnectionBadge on={p.hasKey} />}>
        <SecretField label="Secret key" saved={p.hasKey} value={secrets.paystack} onChange={(v) => setSecrets({ ...secrets, paystack: v })} hint="Starts with sk_live_ (or sk_test_ while testing)." />
        <Field label="Return page after payment" hint="Optional. Where customers land after paying.">
          <input className="input" type="url" value={p.callbackUrl || ''} onChange={(e) => set('paystack.callbackUrl', e.target.value)} placeholder="https://yourbusiness.com/thank-you" />
        </Field>
      </SettingsCard>

      <SettingsCard title="Payment confirmations" description="Lets Paystack tell Closer when a customer has paid.">
        <CopyField label="Webhook URL" value={`${API_URL}/webhooks/paystack`} hint="In Paystack, go to Settings → API Keys & Webhooks and paste this as the webhook URL." />
      </SettingsCard>
    </>
  );
}
