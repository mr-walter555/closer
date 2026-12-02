import { Bell, CreditCard, TriangleAlert, Users } from 'lucide-react';
import { EmptyState } from '../../components/ui';
import { Badge } from '@/components/shadcn/badge';
import { money } from '../../lib/hooks';
import { PLANS, PLANS_ARE_PLACEHOLDERS, planById, planLabel } from '../../lib/plans';
import { SettingsCard } from './sections';

/* Sections that need server support (shell step 2). They explain what's coming
   instead of showing controls that wouldn't work. */

// Dashed outline = "not built yet", visually distinct from real, working sections (which are cards).
const SOON = 'rounded-xl border border-dashed border-border-strong';

export function TeamSection() {
  return (
    <div className={SOON}>
      <EmptyState
        icon={Users}
        title="Team members are coming next"
        hint="Invite teammates, give them Owner, Admin or Agent roles, and assign chats to them."
      />
    </div>
  );
}

export function NotificationsSection() {
  return (
    <div className={SOON}>
      <EmptyState icon={Bell} title="Notifications are coming soon" hint="Choose when to be told about handoffs, payments and failed messages." />
    </div>
  );
}

export function BillingSection({ plan }) {
  const current = plan && planById(plan.id);
  return (
    <>
      {PLANS_ARE_PLACEHOLDERS && (
        <div role="note" className="flex items-start gap-3 rounded-xl border border-warning-border bg-warning-subtle px-4 py-3 text-sm text-warning-text">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          Plan names, prices and limits below are placeholders.
        </div>
      )}

      {current ? (
        <SettingsCard title="Current plan" description={planLabel(plan)}>
          <dl className="grid gap-2 sm:grid-cols-3">
            <Stat label="Price" value={`${money(current.priceMonthly)}/mo`} />
            <Stat label="Team seats" value={current.seats} />
            <Stat label="Conversations / month" value={current.conversations.toLocaleString('en-NG')} />
          </dl>
        </SettingsCard>
      ) : (
        <div className={SOON}>
          <EmptyState icon={CreditCard} title="Billing isn't set up yet" hint="Plans, invoices and payment methods will appear here." />
        </div>
      )}

      <SettingsCard title="Plans" description="Upgrade or change plans at any time. Billing management is coming next.">
        <ul className="divide-y divide-border">
          {PLANS.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div>
                <div className="flex items-center gap-2 text-body font-medium">
                  {p.name}
                  {current?.id === p.id && <Badge variant="secondary">Current</Badge>}
                </div>
                <div className="text-meta text-tertiary">
                  {p.seats} seats · {p.conversations.toLocaleString('en-NG')} conversations · {p.aiReplies.toLocaleString('en-NG')} AI replies
                </div>
              </div>
              <div className="text-body font-semibold tabular-nums">{money(p.priceMonthly)}/mo</div>
            </li>
          ))}
        </ul>
      </SettingsCard>
    </>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-lg border border-border bg-surface-sunken px-3 py-2">
      <dt className="text-caption text-tertiary">{label}</dt>
      <dd className="mt-0.5 text-body-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
