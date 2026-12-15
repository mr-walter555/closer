import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Cake, Plus, Search, ShoppingBag, Users, Wallet, X } from 'lucide-react';
import { Avatar, EmptyState, Skeleton } from '@/components/ui';
import Table from '@/components/Table';
import { Card } from '@/components/shadcn/card';
import { cn } from '@/lib/utils';
import { useApi } from '@/lib/api';
import { money, timeAgo, useFetch } from '@/lib/hooks';
import { formatPhone } from '@/lib/format';
import { usePageFocus } from '@/lib/usePageFocus';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { toast } from '@/components/Toast';

/*
  Customers — built to the Maritime "Customers" artboard in Paper:
    header (title · "N people have chatted with <agent>. M have bought." · search)
    → tabs (All · Buyers · New this week · Birthdays soon)
    → table on the left, the selected customer's profile on the right.
  Data: /customers, /customers/:id, /conversations?mode=human, /business.
*/

const WEEK = 7 * 86400000;
const BIRTHDAY_WINDOW_DAYS = 30;
const CHANNEL_SHORT = { whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Messenger', tiktok: 'TikTok' };
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const ORDER_STATUS = {
  pending_payment: ['Awaiting', 'bg-warning-subtle text-warning-text'],
  paid: ['Paid', 'bg-success-subtle text-success-text'],
  fulfilled: ['Delivered', 'bg-surface-active text-secondary'],
  failed: ['Failed', 'bg-danger-subtle text-danger-text'],
  cancelled: ['Cancelled', 'bg-surface-active text-secondary'],
};

/** "WhatsApp" · "Instagram" · "WhatsApp, IG" from the channels a customer has used. */
function channelsOf(c) {
  const keys = Object.keys(c.identities || {});
  if (!keys.length && c.phone) keys.push('whatsapp');
  if (keys.length === 1) return CHANNEL_SHORT[keys[0]] || keys[0];
  return keys.map((k) => (k === 'instagram' ? 'IG' : CHANNEL_SHORT[k] || k)).join(', ');
}

/** Days until a "14 Mar"-style birthday (0 = today), or null if it can't be read. */
function daysToBirthday(b) {
  if (!b) return null;
  const m = String(b)
    .toLowerCase()
    .match(/(\d{1,2})\s*([a-z]{3})/);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2]);
  if (month < 0) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let next = new Date(today.getFullYear(), month, Number(m[1]));
  if (next < today) next = new Date(today.getFullYear() + 1, month, Number(m[1]));
  return Math.round((next - today) / 86400000);
}

const isNew = (c) => c.createdAt && Date.now() - new Date(c.createdAt).getTime() < WEEK;

/** Turns a saved fact into a short chip: dress_size 12 → "Dress size 12", favourite_colour → "Favourite: emerald". */
function factChip({ key, value }) {
  if (!value) return null;
  if (/dress_?size/i.test(key)) return `Dress size ${value}`;
  if (/size/i.test(key)) return `Size ${value}`;
  if (/favou?rite_?colou?r/i.test(key)) return `Favourite: ${String(value).toLowerCase()}`;
  return value;
}

/** The grey line under a name: what matters about them at a glance. */
function subline(c, waiting) {
  if (waiting) return { text: `Waiting for you${waiting.reason ? ` · ${waiting.reason}` : ''}`, urgent: true };
  const facts = c.facts || [];
  const city = facts.find((f) => /city|location|area/i.test(f.key))?.value;
  const size = facts.find((f) => /size/i.test(f.key))?.value;
  const other = facts.find((f) => !/city|location|area|size|colou?r|preference/i.test(f.key))?.value;
  const parts = [city, size && `Size ${size}`, !city && !size && other, isNew(c) && 'New'].filter(Boolean);
  return { text: parts.join(' · ') };
}

export default function Customers() {
  const headingRef = usePageFocus();
  useDocumentTitle('Customers');
  const [params, setParams] = useSearchParams();

  const customers = useFetch('/customers', { interval: 30000 });
  const waitingConvs = useFetch('/conversations?mode=human', { interval: 15000 });
  const business = useFetch('/business');
  const agentName = business.data?.agent?.displayName || 'your AI agent';

  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');

  // Who's waiting for a person, keyed by customer id, with the short reason ("refund").
  const waitingBy = useMemo(() => {
    const map = {};
    for (const c of waitingConvs.data || []) {
      const id = c.customer?._id;
      if (id) map[id] = { reason: (c.handoffReason || '').match(/"([^"]+)"/)?.[1] || '' };
    }
    return map;
  }, [waitingConvs.data]);

  const all = customers.data || [];
  const tabs = [
    { key: 'all', label: 'All', match: () => true },
    { key: 'buyers', label: 'Buyers', match: (c) => (c.ordersCount || 0) > 0 },
    { key: 'new', label: 'New this week', match: isNew },
    {
      key: 'birthdays',
      label: 'Birthdays soon',
      match: (c) => (daysToBirthday(c.birthday) ?? 999) <= BIRTHDAY_WINDOW_DAYS,
    },
  ];
  const term = q.trim().toLowerCase();
  const rows = all
    .filter(tabs.find((t) => t.key === tab).match)
    .filter(
      (c) =>
        !term ||
        `${c.name} ${c.phone} ${c.email || ''} ${(c.facts || []).map((f) => f.value).join(' ')}`
          .toLowerCase()
          .includes(term)
    );

  const buyers = all.filter((c) => (c.ordersCount || 0) > 0).length;

  // The selected customer lives in the URL (?c=…) so a link or refresh keeps it. Default: the first row.
  const selectedId = params.get('c') || rows[0]?._id;
  const select = (id) => {
    const next = new URLSearchParams(params);
    next.set('c', id);
    setParams(next, { replace: true });
  };

  const columns = [
    {
      id: 'customer',
      header: 'Customer',
      accessorFn: (c) => c.name || c.phone || '',
      cell: ({ row: { original: c } }) => {
        const line = subline(c, waitingBy[c._id]);
        return (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              select(c._id);
            }}
            className="focus-ring flex items-center gap-3 rounded-control text-left"
          >
            <Avatar name={c.name} seed={c._id} size="sm" />
            <span className="min-w-0">
              <span className="block truncate text-meta font-semibold text-primary">
                {c.name || formatPhone(c.phone)}
              </span>
              {line.text && (
                <span
                  className={cn('block truncate text-caption', line.urgent ? 'text-warning-text' : 'text-tertiary')}
                >
                  {line.text}
                </span>
              )}
            </span>
          </button>
        );
      },
      meta: { th: 'px-4', td: 'px-4 py-3' },
    },
    {
      id: 'channel',
      header: 'Channel',
      accessorFn: channelsOf,
      meta: { th: 'px-3', td: 'px-3 py-3 text-meta whitespace-nowrap text-secondary' },
    },
    {
      id: 'orders',
      header: 'Orders',
      accessorFn: (c) => c.ordersCount || 0,
      sortDescFirst: true,
      meta: { align: 'right', th: 'px-3', td: 'px-3 py-3 text-right text-meta text-primary tabular-nums' },
    },
    {
      id: 'spent',
      header: 'Spent',
      accessorFn: (c) => c.totalSpent || 0,
      cell: ({ getValue }) => (getValue() ? money(getValue()) : <span className="font-normal text-tertiary">—</span>),
      sortDescFirst: true,
      meta: {
        align: 'right',
        th: 'px-3',
        td: 'px-3 py-3 text-right text-meta font-semibold text-primary tabular-nums',
      },
    },
    {
      id: 'lastSeen',
      header: 'Last seen',
      accessorFn: (c) => (c.lastSeenAt ? new Date(c.lastSeenAt).getTime() : 0),
      cell: ({ row }) => timeAgo(row.original.lastSeenAt),
      sortDescFirst: true, // most recent first
      meta: { align: 'right', th: 'px-4', td: 'px-4 py-3 text-right text-meta whitespace-nowrap text-tertiary' },
    },
  ];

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
              Customers
            </h1>
            <p className="mt-0.5 text-meta text-tertiary">
              {customers.loading
                ? ' '
                : `${all.length} ${all.length === 1 ? 'person has' : 'people have'} chatted with ${agentName}. ${buyers} ${buyers === 1 ? 'has' : 'have'} bought.`}
            </p>
          </div>
          <label className="flex h-10 w-full items-center gap-2 rounded-xs border border-border bg-surface px-3 shadow-xs transition-colors focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--accent-subtle-border)] sm:w-72">
            <Search size={15} className="shrink-0 text-icon" aria-hidden="true" />
            <input
              id="global-search"
              type="search"
              aria-label="Search customers by name, phone, size or city"
              placeholder="Name, phone, size, city…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && (setQ(''), e.currentTarget.blur())}
              className="min-w-0 flex-1 bg-transparent text-meta text-primary outline-none placeholder:text-tertiary [&::-webkit-search-cancel-button]:hidden"
            />
          </label>
        </header>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* ── List ── */}
          <Card as="section" padding="none" aria-label="Customer list">
            <div role="tablist" aria-label="Filter customers" className="flex flex-wrap gap-2 p-4">
              {tabs.map((t) => {
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(t.key)}
                    className={cn(
                      'focus-ring inline-flex h-8 items-center rounded-full border px-3 text-meta font-medium transition-colors',
                      active
                        ? 'border-accent bg-accent text-on-accent'
                        : 'border-border bg-surface text-secondary hover:border-border-strong hover:text-primary'
                    )}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {customers.loading ? (
              <div className="space-y-2 p-4 pt-0">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 rounded-control" />
                ))}
              </div>
            ) : !rows.length ? (
              <EmptyState
                size="sm"
                icon={term ? Search : Users}
                title={term ? 'No matches' : all.length ? 'Nobody here yet' : 'No customers yet'}
                hint={
                  term
                    ? 'Try a different name, phone, size or city.'
                    : all.length
                      ? 'No customers match this tab.'
                      : `Everyone who messages ${agentName} shows up here.`
                }
                className="pb-10"
              />
            ) : (
              <Table
                data={rows}
                columns={columns}
                caption="Customers"
                minWidth={620}
                selectedId={selectedId}
                onRowClick={(c) => select(c._id)}
                rowClassName={(c, selected) => (selected ? 'bg-accent-subtle' : 'hover:bg-surface-hover')}
              />
            )}
          </Card>

          {/* ── Profile ── */}
          {selectedId && (
            <Profile
              key={selectedId}
              id={selectedId}
              agentName={business.data?.agent?.displayName || 'AI'}
              onSaved={customers.reload}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────── Profile ───────────────────────────── */

function Profile({ id, agentName, onSaved }) {
  const api = useApi();
  const { data, loading, reload } = useFetch(`/customers/${id}`);
  const [adding, setAdding] = useState(false);
  const [fact, setFact] = useState('');
  const [editingNote, setEditingNote] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => setNote(data?.customer?.notes || ''), [data?.customer?.notes]);

  if (loading || !data) {
    return (
      <Card as="aside" className="space-y-4" aria-label="Customer profile">
        <Skeleton className="mx-auto size-16 rounded-full" />
        <Skeleton className="mx-auto h-5 w-40" />
        <Skeleton className="h-20 rounded-control" />
        <Skeleton className="h-24 rounded-control" />
      </Card>
    );
  }

  const { customer: c, orders = [], conversations = [] } = data;
  const latestChat = [...conversations].sort(
    (a, b) => new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0)
  )[0];
  const since = c.createdAt
    ? new Date(c.createdAt).toLocaleDateString('en-NG', {
        month: 'short',
        ...(new Date(c.createdAt).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
      })
    : null;
  const facts = (c.facts || []).map((f) => ({ key: f.key, label: factChip(f) })).filter((f) => f.label);

  const save = async (body, done) => {
    try {
      await api(`/customers/${id}`, { method: 'PATCH', body });
      await reload();
      onSaved?.();
      done?.();
    } catch (e) {
      toast.error(`Couldn't save. ${e.message}`);
    }
  };

  const addFact = (e) => {
    e.preventDefault();
    const value = fact.trim();
    if (!value) return;
    save({ setFacts: [{ key: `note_${Date.now().toString(36)}`, value }] }, () => {
      setFact('');
      setAdding(false);
    });
  };

  return (
    // padding="none": each profile section sets its own padding. overflow-visible keeps focus rings at the edges whole.
    <Card as="aside" padding="none" className="overflow-visible" aria-label={`Profile: ${c.name}`}>
      {/* ── Who ── */}
      <div className="flex flex-col items-center px-5 pt-6 pb-5 text-center">
        <Avatar name={c.name} seed={c._id} size="lg" />
        <h2 className="mt-3 text-body-lg font-semibold text-primary">{c.name}</h2>
        <p className="mt-0.5 text-caption text-tertiary">
          {[formatPhone(c.phone), since && `Customer since ${since}`].filter(Boolean).join(' · ')}
        </p>
        <div className="mt-4 flex gap-2">
          {latestChat ? (
            <>
              <Link to={`/inbox/${latestChat._id}`} className="btn-primary btn-sm">
                Open chat
              </Link>
              <Link to={`/inbox/${latestChat._id}`} className="btn-secondary btn-sm">
                Request payment
              </Link>
            </>
          ) : (
            <span className="text-caption text-tertiary">No chat yet</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 px-5">
        <Tile value={c.totalSpent ? money(c.totalSpent) : '—'} label="Spent" />
        <Tile value={c.ordersCount || 0} label="Orders" />
        <Tile value={c.birthday || '—'} label="Birthday" />
      </div>

      {/* ── What the agent knows ── */}
      <section className="px-5 pt-5" aria-labelledby="knows">
        <Heading id="knows">What {agentName} knows</Heading>
        <ul className="flex flex-wrap gap-1.5">
          {facts.map((f) => (
            <li
              key={f.key}
              className="group inline-flex items-center gap-1 rounded-full border border-accent-subtle-border bg-accent-subtle py-1 pr-1.5 pl-2.5 text-caption text-primary"
            >
              {f.label}
              <button
                type="button"
                onClick={() => save({ removeFacts: [f.key] })}
                aria-label={`Remove "${f.label}"`}
                className="grid size-4 place-items-center rounded-full text-tertiary opacity-0 transition-opacity group-hover:opacity-100 hover:text-primary focus-visible:opacity-100"
              >
                <X size={11} aria-hidden="true" />
              </button>
            </li>
          ))}
          <li>
            {adding ? (
              <form onSubmit={addFact} className="flex items-center gap-1">
                <input
                  autoFocus
                  value={fact}
                  onChange={(e) => setFact(e.target.value)}
                  onBlur={() => !fact.trim() && setAdding(false)}
                  onKeyDown={(e) => e.key === 'Escape' && (setFact(''), setAdding(false))}
                  placeholder="e.g. Size 14"
                  aria-label="New detail"
                  className="h-7 w-32 rounded-full border border-accent bg-surface px-2.5 text-caption text-primary outline-none"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="focus-ring inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-border-strong px-2.5 text-caption text-secondary hover:text-primary"
              >
                <Plus size={12} aria-hidden="true" /> Add
              </button>
            )}
          </li>
        </ul>
      </section>

      {/* ── Note ── */}
      <section className="px-5 pt-5" aria-labelledby="note">
        <Heading id="note">Note</Heading>
        {editingNote ? (
          <div>
            <textarea
              autoFocus
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-label="Note about this customer"
              placeholder="e.g. Prefers delivery after 4pm"
              className="w-full resize-none rounded-control border border-accent bg-surface p-3 text-meta text-primary outline-none"
            />
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                className="btn-tertiary btn-sm"
                onClick={() => {
                  setNote(c.notes || '');
                  setEditingNote(false);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => save({ notes: note.trim() }, () => setEditingNote(false))}
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEditingNote(true)}
            className={cn(
              'focus-ring block w-full rounded-control border p-3 text-left text-meta transition-colors',
              c.notes
                ? 'border-warning-border bg-warning-subtle text-primary hover:border-warning'
                : 'border-dashed border-border-strong text-tertiary hover:text-primary'
            )}
          >
            {c.notes || 'Add a note for your team…'}
          </button>
        )}
      </section>

      {/* ── Orders ── */}
      <section className="px-5 pt-5 pb-5" aria-labelledby="orders">
        <Heading id="orders">Orders</Heading>
        {orders.length ? (
          <ul className="divide-y divide-border-subtle">
            {orders.map((o) => {
              const [label, tone] = ORDER_STATUS[o.status] || [o.status, 'bg-surface-active text-secondary'];
              const first = o.items?.[0];
              const name = first
                ? `${first.quantity > 1 ? `${first.quantity}× ` : ''}${first.name}${o.items.length > 1 ? ` +${o.items.length - 1}` : ''}`
                : o.paymentReference;
              return (
                <li key={o._id} className="flex items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 truncate text-meta text-primary">{name}</span>
                  <span
                    data-status-pill
                    className={cn(
                      'inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full px-2 text-caption font-semibold',
                      tone
                    )}
                  >
                    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
                    {label}
                  </span>
                  <span className="w-20 shrink-0 text-right text-meta font-semibold text-primary tabular-nums">
                    {money(o.total, o.currency)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-meta text-tertiary">No orders yet.</p>
        )}
      </section>
    </Card>
  );
}

function Heading({ id, children }) {
  return (
    <h3 id={id} className="mb-2 text-caption font-semibold tracking-wide text-tertiary uppercase">
      {children}
    </h3>
  );
}

function Tile({ value, label }) {
  const Icon = label === 'Spent' ? Wallet : label === 'Orders' ? ShoppingBag : Cake;
  return (
    <div className="relative rounded-control bg-bg p-3">
      <Icon size={16} strokeWidth={1.8} aria-hidden="true" className="absolute top-3 right-3 text-icon-muted" />
      <p className="truncate pr-5 text-meta font-bold text-primary tabular-nums">{value}</p>
      <p className="text-caption text-tertiary">{label}</p>
    </div>
  );
}
