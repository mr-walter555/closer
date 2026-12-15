import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BadgeCheck,
  ChevronRight,
  CreditCard,
  Download,
  PackageCheck,
  Plus,
  Receipt,
  Search,
  Wallet,
} from 'lucide-react';
import { Avatar, EmptyState, Skeleton } from '@/components/ui';
import Table from '@/components/Table';
import { Card } from '@/components/shadcn/card';
import { cn } from '@/lib/utils';
import { money, useFetch } from '@/lib/hooks';
import { usePageFocus } from '@/lib/usePageFocus';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import OrderModal from '../inbox/OrderModal';

/*
  Orders — built to the Maritime "Orders" artboard in Paper:
    header (title · Export · Payment request)
    → stat strip (Paid this week · Waiting to be paid · To deliver · Closed by <agent>)
    → filter chips + search → orders table (click a row to open the order; its chat opens from there).
  Data: /orders, /business, /me.
*/

const WEEK = 7 * 86400000;

const STATUS = {
  pending_payment: ['Awaiting payment', 'bg-warning-subtle text-warning-text'],
  paid: ['Paid · to deliver', 'bg-success-subtle text-success-text'],
  fulfilled: ['Delivered', 'bg-surface-active text-secondary'],
  failed: ['Payment failed', 'bg-danger-subtle text-danger-text'],
  cancelled: ['Cancelled', 'bg-surface-active text-secondary'],
};

const FILTERS = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'pending', label: 'Awaiting payment', match: (o) => o.status === 'pending_payment' },
  { key: 'paid', label: 'Paid', match: (o) => o.status === 'paid' },
  { key: 'delivered', label: 'Delivered', match: (o) => o.status === 'fulfilled' },
  { key: 'failed', label: 'Failed', match: (o) => o.status === 'failed' || o.status === 'cancelled' },
];

const CHANNEL_NAMES = { whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Messenger', tiktok: 'TikTok' };

/** The channel an order came through: its conversation's, else the customer's first identity. */
function channelOf(o) {
  if (typeof o.conversation === 'object' && o.conversation?.channel) return o.conversation.channel;
  return Object.keys(o.customer?.identities || {})[0] || (o.customer?.phone ? 'whatsapp' : null);
}

/** "Today, 10:45" · "Yesterday" · "2 Dec". */
function orderDate(iso) {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString())
    return `Today, ${d.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}`;
  if (d.toDateString() === new Date(Date.now() - 86400000).toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
}

/** The conversation an order belongs to (populated object or bare id). */
const convIdOf = (o) => (typeof o.conversation === 'object' ? o.conversation?._id : o.conversation);

const itemsText = (o) => (o.items || []).map((i) => `${i.quantity > 1 ? `${i.quantity}× ` : ''}${i.name}`).join(', ');

/** Delivery zone name for grouping (or the tail of a legacy free-form area). */
const placeOf = (o) => o.deliveryZoneName || (o.delivery?.area || o.delivery?.label || '').split(',').at(-1).trim();

export default function Orders() {
  const headingRef = usePageFocus();
  const navigate = useNavigate();
  useDocumentTitle('Orders');

  const orders = useFetch('/orders', { interval: 15000 });
  const business = useFetch('/business');
  const me = useFetch('/me');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [openOrderId, setOpenOrderId] = useState(null);

  const agentName = business.data?.agent?.displayName || 'AI';
  const ownerName = (me.data?.user?.name || 'You').split(' ')[0];
  const all = useMemo(() => orders.data || [], [orders.data]);
  const openOrder = all.find((o) => o._id === openOrderId) || null;

  const stats = useMemo(() => {
    const now = Date.now();
    const paid = all.filter(
      (o) =>
        (o.status === 'paid' || o.status === 'fulfilled') && now - new Date(o.paidAt || o.createdAt).getTime() < WEEK
    );
    const pending = all.filter((o) => o.status === 'pending_payment');
    const toDeliver = all.filter((o) => o.status === 'paid');
    const places = {};
    for (const o of toDeliver) {
      const p = placeOf(o);
      if (p) places[p] = (places[p] || 0) + 1;
    }
    const closed = all.filter((o) => o.status === 'paid' || o.status === 'fulfilled');
    return {
      paidValue: paid.reduce((s, o) => s + (o.total || 0), 0),
      paidCount: paid.length,
      pendingValue: pending.reduce((s, o) => s + (o.total || 0), 0),
      pendingCount: pending.length,
      pendingByAgent: pending.some((o) => o.createdBy === 'ai'),
      toDeliver: toDeliver.length,
      places: Object.entries(places)
        .sort((a, b) => b[1] - a[1])
        .map(([p, n]) => `${n} in ${p}`)
        .join(', '),
      closedByAgent: closed.length
        ? Math.round((closed.filter((o) => o.createdBy === 'ai').length / closed.length) * 100)
        : null,
    };
  }, [all]);

  const counts = Object.fromEntries(FILTERS.map((f) => [f.key, all.filter(f.match).length]));
  const term = q.trim().toLowerCase();
  const rows = all
    .filter(FILTERS.find((f) => f.key === filter).match)
    .filter(
      (o) =>
        !term ||
        `${o.paymentReference} ${o.customer?.name} ${o.customer?.phone} ${itemsText(o)}`.toLowerCase().includes(term)
    );

  const createdBy = (o) => (o.createdBy === 'ai' ? agentName : ownerName);
  const exportCsv = () => downloadCsv(rows, createdBy);

  const columns = useMemo(
    () => [
      {
        id: 'order',
        header: 'Order',
        accessorKey: 'paymentReference',
        meta: { th: 'px-4', td: 'px-4 py-3 text-meta tracking-wide whitespace-nowrap text-secondary tabular-nums' },
      },
      {
        id: 'customer',
        header: 'Customer',
        accessorFn: (o) => o.customer?.name || '',
        cell: ({ row: { original: o } }) => {
          const channel = channelOf(o);
          return (
            <span className="flex items-center gap-2.5">
              <Avatar name={o.customer?.name} seed={o.customer?._id} size="sm" />
              <span className="min-w-0">
                <span className="block truncate text-meta font-semibold text-primary">
                  {o.customer?.name || 'Customer'}
                </span>
                {channel && (
                  <span className="block text-caption text-tertiary">{CHANNEL_NAMES[channel] || channel}</span>
                )}
              </span>
            </span>
          );
        },
        meta: { th: 'px-3', td: 'px-3 py-3' },
      },
      {
        id: 'items',
        header: 'Items',
        accessorFn: itemsText,
        enableSorting: false,
        cell: ({ getValue }) => <span className="line-clamp-2">{getValue()}</span>,
        meta: { th: 'px-3', td: 'max-w-64 px-3 py-3 text-meta text-secondary' },
      },
      {
        id: 'createdBy',
        header: 'Created by',
        accessorFn: (o) => (o.createdBy === 'ai' ? agentName : ownerName),
        meta: { th: 'px-3', td: 'px-3 py-3 text-meta whitespace-nowrap text-secondary' },
      },
      {
        id: 'date',
        header: 'Date',
        accessorFn: (o) => new Date(o.createdAt).getTime(),
        cell: ({ row }) => orderDate(row.original.createdAt),
        sortDescFirst: true, // newest first on the first click
        meta: { th: 'px-3', td: 'px-3 py-3 text-meta whitespace-nowrap text-secondary' },
      },
      {
        id: 'status',
        header: 'Status',
        accessorFn: (o) => (STATUS[o.status] || [o.status])[0],
        cell: ({ row: { original: o } }) => {
          const [label, tone] = STATUS[o.status] || [o.status, 'bg-surface-active text-secondary'];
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
          th: 'px-3',
          td: 'px-3 py-3 text-right text-meta font-semibold whitespace-nowrap text-primary tabular-nums',
        },
      },
      {
        id: 'open',
        header: () => <span className="sr-only">Open</span>,
        enableSorting: false,
        cell: ({ row: { original: o } }) => {
          const convId = convIdOf(o);
          return convId ? (
            <Link
              to={`/inbox/${convId}`}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Open the chat for order ${o.paymentReference}`}
              className="icon-btn size-7 text-icon"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
          ) : null;
        },
        meta: { th: 'w-10 px-2', td: 'px-2 py-3 text-right' },
      },
    ],
    [agentName, ownerName]
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="page-wrap px-4 pt-6 pb-16 sm:px-6 lg:px-8">
        {/* ── Header ── */}
        <header className="flex flex-wrap items-start justify-between gap-4 pb-6">
          <div className="min-w-0">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="text-heading font-bold tracking-tight text-primary outline-none"
            >
              Orders
            </h1>
            <p className="mt-0.5 text-meta text-tertiary">
              Every payment request sent by {agentName} or your team, and what happened to it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={exportCsv} disabled={!rows.length}>
              <Download size={15} aria-hidden="true" /> Export
            </button>
            <Link to="/inbox" className="btn-primary">
              <Plus size={16} aria-hidden="true" />{' '}
              {business.data?.bankTransfer?.accountNumber ? 'Bank details' : 'Payment link'}
            </Link>
          </div>
        </header>

        {/* ── Stat strip ── */}
        <section aria-label="Summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat
            icon={Wallet}
            loading={orders.loading}
            label="Paid this week"
            value={money(stats.paidValue)}
            note={`${stats.paidCount} order${stats.paidCount === 1 ? '' : 's'}`}
          />
          <Stat
            icon={CreditCard}
            loading={orders.loading}
            label="Waiting to be paid"
            value={money(stats.pendingValue)}
            note={
              stats.pendingCount
                ? `${stats.pendingCount} link${stats.pendingCount === 1 ? '' : 's'}${stats.pendingByAgent ? `, ${agentName} follows up` : ''}`
                : 'None open'
            }
            urgent={stats.pendingCount > 0}
            selected={filter === 'pending'}
            onClick={stats.pendingCount ? () => setFilter('pending') : undefined}
          />
          <Stat
            icon={PackageCheck}
            loading={orders.loading}
            label="To deliver"
            value={stats.toDeliver}
            note={stats.places || (stats.toDeliver ? 'Paid, not yet delivered' : 'All delivered')}
            onClick={stats.toDeliver ? () => setFilter('paid') : undefined}
          />
          <Stat
            icon={BadgeCheck}
            loading={orders.loading}
            label={`Closed by ${agentName}`}
            value={stats.closedByAgent === null ? '—' : `${stats.closedByAgent}%`}
            note="of paid orders"
          />
        </section>

        {/* ── Filters + table ── */}
        <Card as="section" padding="none" aria-label="Orders" className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div role="tablist" aria-label="Filter orders" className="flex flex-wrap gap-2">
              {FILTERS.map((f) => {
                const active = filter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(f.key)}
                    className={cn(
                      'focus-ring inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-meta font-medium transition-colors',
                      active
                        ? 'border-accent bg-accent text-on-accent'
                        : 'border-border bg-surface text-secondary hover:border-border-strong hover:text-primary'
                    )}
                  >
                    {f.label}
                    <span className={cn('tabular-nums', active ? 'opacity-80' : 'text-tertiary')}>{counts[f.key]}</span>
                  </button>
                );
              })}
            </div>
            <label className="flex h-10 w-full items-center gap-2 rounded-xs border border-border bg-bg px-3 transition-colors focus-within:border-accent focus-within:bg-surface focus-within:shadow-[0_0_0_3px_var(--accent-subtle-border)] sm:w-64">
              <Search size={15} className="shrink-0 text-icon" aria-hidden="true" />
              <input
                id="global-search"
                type="search"
                aria-label="Search order or customer"
                placeholder="Search order or customer"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && (setQ(''), e.currentTarget.blur())}
                className="min-w-0 flex-1 bg-transparent text-meta text-primary outline-none placeholder:text-tertiary [&::-webkit-search-cancel-button]:hidden"
              />
            </label>
          </div>

          {orders.loading ? (
            <div className="space-y-2 p-4 pt-0">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12 rounded-control" />
              ))}
            </div>
          ) : !rows.length ? (
            <EmptyState
              size="sm"
              icon={term ? Search : Receipt}
              title={term ? 'No matches' : all.length ? 'Nothing here' : 'No orders yet'}
              hint={
                term
                  ? 'Try a different order number or name.'
                  : all.length
                    ? 'No orders with this status.'
                    : `Payment requests sent by ${agentName} or your team show up here.`
              }
              className="pb-10"
            />
          ) : (
            <Table
              data={rows}
              columns={columns}
              caption="Orders"
              minWidth={880}
              onRowClick={(o) => setOpenOrderId(o._id)}
              rowClickable={() => true}
              rowClassName={() => 'hover:bg-surface-hover'}
            />
          )}
        </Card>
      </div>

      {openOrder && (
        <OrderModal
          order={openOrder}
          agentName={agentName}
          onClose={() => setOpenOrderId(null)}
          onChanged={() => orders.reload()}
          onOpenChat={() => {
            const convId = convIdOf(openOrder);
            setOpenOrderId(null);
            if (convId) navigate(`/inbox/${convId}`);
          }}
        />
      )}
    </div>
  );
}

/** One segment of the stat strip. The urgent one gets a buoy-orange top edge; some filter the table. */
function Stat({ icon: Icon, label, value, note, urgent, selected, loading, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Card
      as={Tag}
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn('relative text-left', onClick && 'focus-ring transition-colors hover:bg-surface-hover')}
    >
      {urgent && !selected && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-warning" />}
      {Icon && (
        <Icon size={18} strokeWidth={1.8} aria-hidden="true" className="absolute top-5 right-5 text-icon-muted" />
      )}
      <p className="pr-7 text-body font-semibold text-secondary">{label}</p>
      {loading ? (
        <>
          <Skeleton className="mt-3 h-8 w-32" />
          <Skeleton className="mt-3 h-4 w-28" />
        </>
      ) : (
        <>
          <p className="mt-2 text-display font-bold tracking-tight text-primary tabular-nums">{value}</p>
          {note && <p className="mt-2 truncate text-caption text-tertiary">{note}</p>}
        </>
      )}
    </Card>
  );
}

/** Downloads the rows on screen as a CSV file. */
function downloadCsv(rows, createdBy) {
  const header = ['Order', 'Customer', 'Phone', 'Items', 'Created by', 'Date', 'Status', 'Delivery fee', 'Total'];
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((o) =>
    [
      o.paymentReference,
      o.customer?.name,
      o.customer?.phone,
      itemsText(o),
      createdBy(o),
      new Date(o.createdAt).toISOString(),
      (STATUS[o.status] || [o.status])[0],
      o.deliveryFee || 0,
      o.total,
    ]
      .map(cell)
      .join(',')
  );
  const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
