import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, Bot, ChevronDown, MessageCircle, PackageCheck, Plus, Search, Wallet } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Avatar, Menu, Skeleton } from '@/components/ui';
import Table from '@/components/Table';
import { Card as UiCard, CardHeader, CardTitle } from '@/components/shadcn/card';
import { cn } from '@/lib/utils';
import { money, timeAgo, useFetch } from '@/lib/hooks';
import { usePageFocus } from '@/lib/usePageFocus';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

/*
  Dashboard — built to the Maritime "Dashboard" artboard in Paper:
    header (greeting · search · range · payment request)
    → four stat cards (Revenue · Paid orders · Conversations · Handled by <agent>)
    → Revenue by day (paid vs link-sent-not-paid) + Needs you
    → Recent orders.
  Data: /me, /business, /stats, /orders, /conversations.
*/

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const RANGES = [
  { days: 7, label: 'Last 7 days' },
  { days: 14, label: 'Last 14 days' },
];

const ORDER_STATUS = {
  paid: ['Paid', 'bg-success-subtle text-success-text'],
  fulfilled: ['Fulfilled', 'bg-accent-subtle text-primary'],
  pending_payment: ['Awaiting payment', 'bg-warning-subtle text-warning-text'],
  failed: ['Failed', 'bg-danger-subtle text-danger-text'],
  cancelled: ['Cancelled', 'bg-surface-active text-secondary'],
};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const weekday = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-NG', { weekday: 'short' });
const longDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'short' });

/** Smallest tidy step (1, 2, 2.5, 5 × 10ⁿ) at or above n — keeps gridlines on round numbers. */
function niceStep(n) {
  if (n <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (n <= m * p) return m * p;
  return 10 * p;
}

/** Compact money for axis labels: ₦60k, ₦1.2m. */
function shortMoney(n) {
  if (n >= 1e6) return `₦${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}m`;
  if (n >= 1e3) return `₦${Math.round(n / 1e3)}k`;
  return `₦${n}`;
}

/** "Customer mentioned "refund"" → "mentioned "refund"". */
const shortReason = (r = '') => r.replace(/^customer\s+/i, '');

export default function Home() {
  const headingRef = usePageFocus();
  useDocumentTitle('Dashboard');
  const [range, setRange] = useState(RANGES[0]);

  const me = useFetch('/me');
  const business = useFetch('/business');
  const stats = useFetch(`/stats?days=${range.days}`, { interval: 30000 });
  const orders = useFetch('/orders', { interval: 30000 });
  const conversations = useFetch('/conversations', { interval: 15000 });

  const currency = business.data?.currency || 'NGN';
  const agentName = business.data?.agent?.displayName || 'your AI agent';
  const userName = me.data?.user?.name || '';
  const firstName = userName.split(' ')[0];

  const empty = {
    revenue: 0,
    ordersPaid: 0,
    conversations: 0,
    newCustomers: 0,
    aiReplies: 0,
    humanReplies: 0,
    pendingValue: 0,
    pendingCount: 0,
    series: [],
  };
  const s = stats.data?.current || empty;
  const prev = stats.data?.previous || null;

  const aiShare =
    s.aiReplies + s.humanReplies ? Math.round((s.aiReplies / (s.aiReplies + s.humanReplies)) * 100) : null;
  const revenueChange = prev?.revenue ? Math.round(((s.revenue - prev.revenue) / prev.revenue) * 100) : null;
  const ordersChange = prev ? s.ordersPaid - prev.ordersPaid : null;
  const loading = stats.loading || orders.loading;
  const period = range.days === 7 ? 'this week' : `in ${range.days} days`;

  return (
    <div className="h-full overflow-y-auto">
      <div className="page-wrap px-4 pt-6 pb-16 sm:px-6 lg:px-8">
        {/* ── Header ── */}
        <header className="flex flex-wrap items-center justify-between gap-4 pb-6">
          <div className="min-w-0">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="text-heading font-bold tracking-tight text-primary outline-none"
            >
              {greeting()}
              {firstName && `, ${firstName}`}
            </h1>
            <p className="mt-0.5 text-meta text-tertiary">
              Here's how {agentName}, your AI agent, did{' '}
              {range.days === 7 ? 'this week' : `over the last ${range.days} days`}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <HeaderSearch />
            <Menu
              align="right"
              trigger={(props) => (
                <button {...props} type="button" className="btn-secondary">
                  {range.label}
                  <ChevronDown size={14} className="text-icon" aria-hidden="true" />
                </button>
              )}
              items={RANGES.map((r) => ({
                label: r.label,
                checked: r.days === range.days,
                onClick: () => setRange(r),
              }))}
            />
            <Link to="/inbox" className="btn-primary">
              <Plus size={16} aria-hidden="true" />{' '}
              {business.data?.bankTransfer?.accountNumber ? 'Bank details' : 'Payment link'}
            </Link>
          </div>
        </header>

        {/* ── Stat cards ── */}
        <section aria-label="At a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard icon={Wallet} label="Revenue" loading={loading} value={money(s.revenue, currency)}>
            {revenueChange !== null && <Change value={revenueChange} suffix="%" />}
            {revenueChange !== null && <span>vs last {range.days} days</span>}
          </StatCard>
          <StatCard icon={PackageCheck} label="Paid orders" loading={loading} value={s.ordersPaid}>
            {ordersChange !== null && ordersChange !== 0 && <Change value={ordersChange} />}
            <span className="truncate">
              {s.pendingCount ? `${money(s.pendingValue, currency)} waiting to be paid` : 'Nothing waiting to be paid'}
            </span>
          </StatCard>
          <StatCard icon={MessageCircle} label="Conversations" loading={loading} value={s.conversations}>
            <span className="rounded-chip bg-accent-subtle px-1.5 py-0.5 font-semibold text-primary">
              {s.newCustomers} new
            </span>
            <span>customers {period}</span>
          </StatCard>
          <HandledCard icon={Bot} loading={loading} name={business.data?.agent?.displayName || 'AI'} share={aiShare} />
        </section>

        {/* ── Revenue by day + Needs you ── */}
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Card
            title="Revenue by day"
            className="lg:col-span-2"
            action={
              loading ? (
                <ChartLegendSkeleton />
              ) : (
                <div className="flex items-center gap-4 text-caption text-secondary" aria-hidden="true">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-[3px] bg-accent-text" /> Paid
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-[3px] bg-accent-subtle-border" /> Link sent, not paid
                  </span>
                </div>
              )
            }
          >
            {loading ? (
              <RevenueChartSkeleton days={range.days} />
            ) : (
              <RevenueChart days={s.series} currency={currency} />
            )}
          </Card>

          <Card
            title="Needs you"
            action={
              <Link
                to="/inbox"
                className="focus-ring rounded-chip text-meta font-semibold text-accent-text hover:underline"
              >
                Open inbox
              </Link>
            }
          >
            <NeedsYou
              conversations={conversations.data}
              orders={orders.data}
              loading={conversations.loading || orders.loading}
              currency={currency}
            />
          </Card>
        </div>

        {/* ── Recent orders ── */}
        <Card
          title="Recent orders"
          className="mt-4"
          action={
            <Link
              to="/orders"
              className="focus-ring rounded-chip text-meta font-semibold text-accent-text hover:underline"
            >
              View all
            </Link>
          }
        >
          {orders.loading ? (
            <OrdersTableSkeleton />
          ) : (
            <OrdersTable
              orders={(orders.data || []).slice(0, 5)}
              agentName={business.data?.agent?.displayName || 'AI'}
              ownerName={firstName || 'You'}
            />
          )}
        </Card>
      </div>
    </div>
  );
}

/* ───────────────────────────── Header search ───────────────────────────── */

/** Searches chats: Enter opens the Inbox filtered to the text. Ctrl/⌘+K focuses it (see App). */
function HeaderSearch() {
  const navigate = useNavigate();
  const location = useLocation();
  const ref = useRef(null);
  const [value, setValue] = useState('');

  // Ctrl/⌘+K pressed on another page brings you here with the box focused.
  useEffect(() => {
    if (location.state?.focusSearch) ref.current?.focus();
  }, [location.state]);

  const submit = (e) => {
    e.preventDefault();
    const q = value.trim();
    navigate(q ? `/inbox?q=${encodeURIComponent(q)}` : '/inbox');
  };

  return (
    <form role="search" onSubmit={submit} className="w-full sm:w-64">
      <label className="flex h-10 items-center gap-2 rounded-xs border border-border bg-surface px-3 text-tertiary shadow-xs transition-colors focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--accent-subtle-border)]">
        <Search size={15} className="shrink-0 text-icon" aria-hidden="true" />
        <input
          ref={ref}
          id="global-search"
          type="search"
          aria-label="Search chats and orders"
          placeholder="Search chats, orders…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setValue('');
              e.currentTarget.blur();
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-meta text-primary outline-none placeholder:text-tertiary [&::-webkit-search-cancel-button]:hidden"
        />
        <kbd className="kbd shrink-0" aria-hidden="true">
          {IS_MAC ? '⌘K' : 'Ctrl K'}
        </kbd>
      </label>
    </form>
  );
}

/* ───────────────────────────── Cards ───────────────────────────── */

/** A titled dashboard card (the shared Card with a title row and an optional action on the right). */
function Card({ title, action, className, children }) {
  return (
    <UiCard as="section" className={className}>
      <CardHeader className="mb-4 items-center gap-3">
        <CardTitle>{title}</CardTitle>
        {action}
      </CardHeader>
      {children}
    </UiCard>
  );
}

function StatCard({ icon: Icon, label, value, loading, children }) {
  return (
    <UiCard className="relative">
      {loading ? (
        <Skeleton className="absolute top-5 right-5 size-[18px] rounded-sm" />
      ) : (
        Icon && (
          <Icon size={18} strokeWidth={1.8} aria-hidden="true" className="absolute top-5 right-5 text-icon-muted" />
        )
      )}
      {loading ? (
        <Skeleton className="h-4 w-24" />
      ) : (
        <p className="pr-7 text-body font-semibold text-secondary">{label}</p>
      )}
      {loading ? (
        <>
          <Skeleton className="mt-3 h-8 w-32" />
          <div className="mt-3 flex items-center gap-2">
            <Skeleton className="h-5 w-12 rounded-chip" />
            <Skeleton className="h-3.5 w-28" />
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-display font-bold tracking-tight text-primary tabular-nums">{value}</p>
          <div className="mt-2 flex min-w-0 items-center gap-2 text-caption text-tertiary">{children}</div>
        </>
      )}
    </UiCard>
  );
}

/** Green "↑ 18%" when up, red "↓ 5%" when down. Carries an arrow and a word for screen readers. */
function Change({ value, suffix = '' }) {
  const up = value >= 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded-chip px-1.5 py-0.5 font-semibold tabular-nums',
        up ? 'bg-success-subtle text-success-text' : 'bg-danger-subtle text-danger-text'
      )}
    >
      <Icon size={12} strokeWidth={2.5} aria-hidden="true" />
      <span className="sr-only">{up ? 'Up' : 'Down'} </span>
      {Math.abs(value)}
      {suffix}
    </span>
  );
}

/** The dark navy card: how much of the replying the AI agent did. */
function HandledCard({ icon: Icon, name, share, loading }) {
  return (
    <UiCard variant="navy" className="relative">
      {loading ? (
        <Skeleton className="absolute top-5 right-5 size-[18px] rounded-sm bg-white/15" />
      ) : (
        Icon && (
          <Icon size={18} strokeWidth={1.8} aria-hidden="true" className="absolute top-5 right-5 text-on-accent/75" />
        )
      )}
      {loading ? (
        <Skeleton className="h-4 w-32 bg-white/15" />
      ) : (
        <p className="pr-7 text-body font-semibold text-on-accent/75">Handled by {name}</p>
      )}
      {loading ? (
        <>
          <Skeleton className="mt-3 h-8 w-20 bg-white/15" />
          <Skeleton className="mt-3 h-1.5 w-full rounded-full bg-white/15" />
        </>
      ) : (
        <>
          <p className="mt-2 text-display font-bold tracking-tight tabular-nums">
            {share === null ? '—' : `${share}%`}
          </p>
          <div
            className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20"
            role="progressbar"
            aria-label={`Replies handled by ${name}`}
            aria-valuenow={share ?? 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full rounded-full bg-white" style={{ width: `${share ?? 0}%` }} />
          </div>
        </>
      )}
    </UiCard>
  );
}

function ChartLegendSkeleton() {
  return (
    <div className="flex items-center gap-4" aria-hidden="true">
      <span className="flex items-center gap-1.5">
        <Skeleton className="size-2.5 rounded-[3px]" />
        <Skeleton className="h-3 w-8" />
      </span>
      <span className="flex items-center gap-1.5">
        <Skeleton className="size-2.5 rounded-[3px]" />
        <Skeleton className="h-3 w-28" />
      </span>
    </div>
  );
}

function RevenueChartSkeleton({ days = 7 }) {
  const heights = Array.from({ length: days }, (_, i) => [46, 63, 38, 78, 54, 88, 65][i % 7]);
  return (
    <div className="relative h-64 pl-12 pb-7 pt-2" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="absolute inset-x-0 border-t border-border-subtle" style={{ top: `${12 + i * 22}%` }} />
      ))}
      <div className="absolute inset-y-2 left-0 flex flex-col justify-between pb-7">
        <Skeleton className="h-3 w-8" />
        <Skeleton className="h-3 w-8" />
        <Skeleton className="h-3 w-8" />
        <Skeleton className="h-3 w-8" />
      </div>
      <div className="relative flex h-full items-end justify-around gap-2 px-2 pb-1">
        {heights.map((height, i) => (
          <div key={i} className="flex h-full w-full max-w-12 items-end justify-center">
            <div
              className="flex w-6 flex-col justify-end overflow-hidden rounded-t-sm"
              style={{ height: `${height}%` }}
            >
              <Skeleton className="h-1/3 w-full rounded-none" />
              <Skeleton className="h-2/3 w-full rounded-none bg-surface-active" />
            </div>
          </div>
        ))}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex justify-between">
        {heights.map((_, i) => (
          <Skeleton key={i} className="h-3 w-7 max-w-full" />
        ))}
      </div>
      <Skeleton className="absolute right-[6%] top-[4%] h-[26px] w-20 rounded-chip" />
    </div>
  );
}

/* ───────────────────────────── Revenue by day ───────────────────────────── */

/** Hover card for one day: date, paid, and links sent but not paid yet. */
function RevenueTooltip({ active, payload, currency }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="rounded-control bg-inverse px-3 py-2 text-inverse-text shadow-md">
      <p className="text-caption opacity-75">{longDate(r.date)}</p>
      <p className="text-meta font-semibold tabular-nums">Paid {money(r.paid, currency)}</p>
      {r.unpaid > 0 && <p className="text-caption tabular-nums opacity-75">Link sent {money(r.unpaid, currency)}</p>}
    </div>
  );
}

/** SVG path for a bar with only its top corners rounded (data ends round, the baseline stays square). */
function topRoundedBar(x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, h, w / 2));
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Revenue by day (Recharts): paid (harbour blue) stacked under link-sent-not-paid (pale navy),
 * 2px surface gap between them, 4px rounded tops. The latest day is solid navy with its total
 * labelled above it. Hovering a day dims the others and shows a tooltip; a visually hidden
 * table carries the same numbers for screen readers.
 */
function RevenueChart({ days, currency }) {
  const [active, setActive] = useState(null);
  const animate = useMemo(() => !reducedMotion(), []);
  const rows = days.map((d) => ({ date: d.date, paid: d.paid || 0, unpaid: d.unpaid || 0 }));
  if (!rows.some((r) => r.paid || r.unpaid))
    return <p className="py-16 text-center text-body text-tertiary">No sales yet.</p>;
  const peak = Math.max(...rows.map((r) => r.paid + r.unpaid), 1);
  const step = niceStep(peak / 3);
  const top = Math.ceil(peak / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const last = rows.length - 1;

  /** Draws one stacked segment. `segment` is 'paid' (bottom) or 'unpaid' (top). */
  const Segment = (segment) =>
    function SegmentShape({ x, y, width, height, index, payload }) {
      const dim = active !== null && active !== index ? 0.45 : 1;
      const total = payload.paid + payload.unpaid;
      if (segment === 'paid') {
        // A day with no money still gets a 2px stub so the day reads as "zero", not "missing".
        if (!total)
          return <rect x={x} y={y + height - 2} width={width} height={2} fill="var(--border)" opacity={dim} />;
        if (!height) return null;
        const isTop = payload.unpaid === 0;
        const fill = index === last ? 'var(--accent)' : 'var(--accent-text)';
        return (
          <path
            d={isTop ? topRoundedBar(x, y, width, height, 4) : `M${x},${y} h${width} v${height} h${-width} Z`}
            fill={fill}
            opacity={dim}
            style={{ transition: 'opacity var(--dur-fast)' }}
          />
        );
      }
      if (!height) return null;
      const gap = payload.paid > 0 ? 2 : 0; // surface gap between the two segments
      return (
        <path
          d={topRoundedBar(x, y, width, Math.max(0, height - gap), 4)}
          fill="var(--accent-subtle-border)"
          opacity={dim}
          style={{ transition: 'opacity var(--dur-fast)' }}
        />
      );
    };

  /** The latest day's total, in a navy chip above its bar (hidden while another day is hovered). */
  const LatestLabel = ({ x, y, width, index }) => {
    if (index !== last || (active !== null && active !== last)) return null;
    const text = money(rows[last].paid, currency);
    const w = text.length * 7.2 + 20;
    const cx = x + width / 2;
    return (
      <g pointerEvents="none">
        <rect x={cx - w / 2} y={y - 34} width={w} height={26} rx={8} fill="var(--accent)" />
        <text
          x={cx}
          y={y - 17}
          textAnchor="middle"
          fontSize={13}
          fontWeight={600}
          fill="var(--text-on-accent)"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {text}
        </text>
      </g>
    );
  };

  const XTick = ({ x, y, payload, index }) => (
    <text
      x={x}
      y={y + 14}
      textAnchor="middle"
      fontSize={12}
      fontWeight={index === last ? 600 : 400}
      fill={index === last ? 'var(--text-primary)' : 'var(--text-tertiary)'}
    >
      {weekday(payload.value)}
    </text>
  );

  return (
    <div>
      <div className="h-64" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            margin={{ top: 36, right: 0, bottom: 0, left: 0 }}
            barCategoryGap="22%"
            accessibilityLayer={false}
            onMouseMove={(s) => setActive(s?.activeTooltipIndex != null ? Number(s.activeTooltipIndex) : null)}
            onMouseLeave={() => setActive(null)}
          >
            <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
            <XAxis dataKey="date" tick={<XTick />} tickLine={false} axisLine={false} interval={0} height={28} />
            <YAxis
              domain={[0, top]}
              ticks={ticks}
              tickFormatter={shortMoney}
              tick={{ fill: 'var(--text-tertiary)', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              width={48}
            />
            <Tooltip
              cursor={false}
              content={<RevenueTooltip currency={currency} />}
              isAnimationActive={false}
              offset={12}
            />
            <Bar
              dataKey="paid"
              stackId="day"
              maxBarSize={64}
              shape={Segment('paid')}
              isAnimationActive={animate}
              animationDuration={320}
            />
            <Bar
              dataKey="unpaid"
              stackId="day"
              maxBarSize={64}
              shape={Segment('unpaid')}
              isAnimationActive={animate}
              animationDuration={320}
            >
              <LabelList dataKey="unpaid" content={(p) => <LatestLabel {...p} y={p.y} />} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <table className="sr-only">
        <caption>Revenue by day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Paid</th>
            <th scope="col">Link sent, not paid</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.date}>
              <th scope="row">{longDate(r.date)}</th>
              <td>{money(r.paid, currency)}</td>
              <td>{money(r.unpaid, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ───────────────────────────── Needs you ───────────────────────────── */

/**
 * Chats worth a look, most urgent first: handed over to a person (highlighted in buoy orange),
 * then customers with an unpaid payment request, then unread chats.
 */
function NeedsYou({ conversations, orders, loading, currency }) {
  if (loading) {
    return (
      <div className="space-y-1">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex gap-3 rounded-control p-3">
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2 pt-0.5">
              <div className="flex justify-between gap-3">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-12" />
              </div>
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-3/4" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const list = conversations || [];
  const unpaidByConv = {};
  for (const o of orders || [])
    if (o.status === 'pending_payment' && o.conversation && !unpaidByConv[o.conversation])
      unpaidByConv[o.conversation] = o;

  const handedOver = list.filter((c) => c.mode === 'human');
  const unpaid = list.filter((c) => c.mode !== 'human' && unpaidByConv[c._id]);
  const unread = list.filter((c) => c.mode === 'ai' && c.unread > 0 && !unpaidByConv[c._id]);
  const items = [
    ...handedOver.map((c) => ({
      c,
      urgent: true,
      line: c.summary || c.lastMessagePreview,
      note: `Handed over · ${shortReason(c.handoffReason || 'needs a person')}`,
    })),
    ...unpaid.map((c) => {
      const order = unpaidByConv[c._id];
      return {
        c,
        line: `${order.paymentMethod === 'bank_transfer' ? 'Bank details sent' : 'Payment link sent'} · ${money(order.total, currency)}, not paid yet`,
      };
    }),
    ...unread.map((c) => ({ c, line: c.summary || c.lastMessagePreview })),
  ].slice(0, 4);

  if (!items.length)
    return <p className="py-10 text-center text-body text-tertiary">All caught up. Nothing needs you right now.</p>;

  return (
    <ul className="space-y-1">
      {items.map(({ c, urgent, line, note }) => (
        <li key={c._id}>
          <Link
            to={`/inbox/${c._id}`}
            className={cn(
              'focus-ring flex gap-3 rounded-control p-3 transition-colors',
              urgent ? 'border border-warning-border bg-warning-subtle hover:border-warning' : 'hover:bg-surface-hover'
            )}
          >
            <Avatar name={c.customer?.name} seed={c.customer?._id} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-meta font-semibold text-primary">{c.customer?.name}</span>
                <span className="shrink-0 text-caption text-tertiary">{timeAgo(c.lastMessageAt)}</span>
              </span>
              <span className="mt-0.5 line-clamp-2 text-meta text-secondary">{line}</span>
              {note && <span className="mt-1 block text-caption font-medium text-warning-text">{note}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ───────────────────────────── Recent orders ───────────────────────────── */

function OrdersTable({ orders, agentName, ownerName }) {
  if (!orders.length)
    return (
      <p className="py-10 text-center text-body text-tertiary">
        No orders yet. Payment requests sent from chats show up here.
      </p>
    );
  const columns = [
    {
      id: 'order',
      header: 'Order',
      accessorKey: 'paymentReference',
      meta: { th: 'px-5', td: 'px-5 py-3 text-meta tracking-wide whitespace-nowrap text-secondary tabular-nums' },
    },
    {
      id: 'customer',
      header: 'Customer',
      accessorFn: (o) => o.customer?.name || 'Customer',
      meta: { th: 'px-3', td: 'px-3 py-3 text-meta font-semibold whitespace-nowrap text-primary' },
    },
    {
      id: 'items',
      header: 'Items',
      accessorFn: (o) => (o.items || []).map((i) => `${i.quantity > 1 ? `${i.quantity} × ` : ''}${i.name}`).join(', '),
      enableSorting: false,
      meta: { th: 'px-3', td: 'max-w-72 truncate px-3 py-3 text-meta text-secondary' },
    },
    {
      id: 'createdBy',
      header: 'Created by',
      accessorFn: (o) => (o.createdBy === 'ai' ? `${agentName} (AI)` : ownerName),
      meta: { th: 'px-3', td: 'px-3 py-3 text-meta whitespace-nowrap text-secondary' },
    },
    {
      id: 'status',
      header: 'Status',
      accessorFn: (o) => (ORDER_STATUS[o.status] || [o.status])[0],
      cell: ({ row: { original: o } }) => {
        const [label, tone] = ORDER_STATUS[o.status] || [o.status, 'bg-surface-active text-secondary'];
        return (
          <span
            data-status-pill
            className={cn(
              'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-caption font-semibold whitespace-nowrap',
              tone
            )}
          >
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
            {label}
          </span>
        );
      },
      meta: { th: 'px-3', td: 'px-3 py-3' },
    },
    {
      id: 'total',
      header: 'Total',
      accessorFn: (o) => o.total || 0,
      cell: ({ row: { original: o } }) => money(o.total, o.currency),
      sortDescFirst: true,
      meta: {
        align: 'right',
        th: 'px-5',
        td: 'px-5 py-3 text-right text-meta font-semibold whitespace-nowrap text-primary tabular-nums',
      },
    },
  ];
  return <Table data={orders} columns={columns} caption="Recent orders" minWidth={720} className="-mx-5 -mb-5" />;
}

function OrdersTableSkeleton() {
  return (
    <div className="-mx-5 -mb-5 overflow-x-auto" aria-hidden="true">
      <table className="w-full min-w-[720px] text-left">
        <thead>
          <tr className="border-y border-border bg-surface-sunken">
            {[24, 20, 28, 20, 16, 14].map((width, i) => (
              <th key={i} className="px-3 py-2.5 first:px-5 last:px-5">
                <Skeleton className="h-3.5" style={{ width: `${width * 4}px` }} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 4 }).map((_, i) => (
            <tr key={i} className="border-b border-border-subtle last:border-0">
              <td className="px-5 py-3">
                <Skeleton className="h-3.5 w-24" />
              </td>
              <td className="px-3 py-3">
                <div className="flex items-center gap-2">
                  <Skeleton className="size-7 rounded-full" />
                  <Skeleton className="h-3.5 w-20" />
                </div>
              </td>
              <td className="px-3 py-3">
                <Skeleton className="h-3.5 w-32 max-w-full" />
              </td>
              <td className="px-3 py-3">
                <Skeleton className="h-3.5 w-16" />
              </td>
              <td className="px-3 py-3">
                <Skeleton className="h-6 w-24 rounded-full" />
              </td>
              <td className="px-5 py-3">
                <Skeleton className="ml-auto h-3.5 w-16" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
