import { Bell, CreditCard, Users } from '@phosphor-icons/react';
import { EmptyState } from '../../components/ui';
import { money } from '../../lib/hooks';
import { PLANS, PLANS_ARE_PLACEHOLDERS, planById, planLabel } from '../../lib/plans';
import { SettingsCard } from './sections';

/* Sections that need server support (shell step 2). They explain what's coming
   instead of showing controls that wouldn't work. */

// Dashed outline = "not built yet", visually distinct from real, working sections.
const SOON = 'rounded-card border border-dashed border-border-strong';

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
        <p role="note" className="mb-6 rounded-control border border-warning-border bg-warning-subtle px-4 py-3 text-meta text-warning-text">
          Plan names, prices and limits below are placeholders.
        </p>
      )}

      {current ? (
        <SettingsCard title="Current plan" description={planLabel(plan)}>
          <dl className="grid gap-4 sm:grid-cols-3">
            <Stat label="Price" value={`${money(current.priceMonthly)}/mo`} />
            <Stat label="Team seats" value={current.seats} />
            <Stat label="Conversations / month" value={current.conversations.toLocaleString('en-NG')} />
          </dl>
        </SettingsCard>
      ) : (
        <div className={`${SOON} mb-8`}>
          <EmptyState icon={CreditCard} title="Billing isn't set up yet" hint="Plans, invoices and payment methods will appear here." />
        </div>
      )}

      <SettingsCard title="Plans" description="Upgrade or change plans at any time. Billing management is coming next.">
        <ul className="divide-y divide-border-subtle">
          {PLANS.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div>
                <div className="flex items-center gap-2 text-body font-medium">
                  {p.name}
                  {current?.id === p.id && <span className="badge bg-accent-subtle text-accent-text">Current</span>}
                </div>
                <div className="text-meta text-secondary">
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
    <div>
      <dt className="text-caption text-secondary">{label}</dt>
      <dd className="mt-1 text-body-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
