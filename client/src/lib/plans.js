/* ════════════════════════════════════════════════════════════════════
   ⚠️  PLACEHOLDER PRICING — replace every value before launch.
   Prices are in Naira per month. Limits are per workspace per month.
   This is the only place plan names, prices and limits are defined.
   ════════════════════════════════════════════════════════════════════ */

export const PLANS_ARE_PLACEHOLDERS = true;
export const TRIAL_DAYS = 14;

export const PLANS = [
  { id: 'starter', name: 'Starter', priceMonthly: 15000, seats: 2, conversations: 500, aiReplies: 2000 },
  { id: 'growth', name: 'Growth', priceMonthly: 35000, seats: 5, conversations: 2000, aiReplies: 10000 },
  { id: 'pro', name: 'Pro', priceMonthly: 75000, seats: 10, conversations: 6000, aiReplies: 30000 },
];

export const planById = (id) => PLANS.find((p) => p.id === id);

/** Short label for the sidebar badge, e.g. "Trial · 9 days left" or "Growth plan". */
export function planLabel(plan) {
  if (!plan) return null;
  if (plan.status === 'trialing' && plan.trialEndsAt) {
    const days = Math.max(0, Math.ceil((new Date(plan.trialEndsAt) - Date.now()) / 86400000));
    return days === 1 ? 'Trial · 1 day left' : `Trial · ${days} days left`;
  }
  const p = planById(plan.id);
  return p ? `${p.name} plan` : null;
}
