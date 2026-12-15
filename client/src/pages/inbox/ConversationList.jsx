import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { GroupedVirtuoso } from 'react-virtuoso';
import { ListFilter, Search } from 'lucide-react';
import { CircleCheck, MessagesSquare, RotateCw } from '@/lib/icons';
import { timeAgo } from '../../lib/hooks';
import { Avatar, Button, EmptyState, Menu, Skeleton } from '../../components/ui';
import { cn } from '@/lib/utils';
import { usePageFocus } from '../../lib/usePageFocus';

/*
  The conversation list (Maritime "Inbox" artboard):
    header — "Inbox", channel filter, search, tabs (All · Needs you · <agent> · Closed)
    list   — in "All", grouped: NEEDS YOU (orange cards) · <AGENT> IS HANDLING · CLOSED.
  Each row: avatar with channel badge · name · time · preview · unread count or tag.
*/

const CHANNEL_OPTIONS = [
  { value: '', label: 'All channels' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'tiktok', label: 'TikTok' },
];

/** "Customer mentioned "refund"" → "Mentioned "refund"". */
function reasonTag(reason = '') {
  const r = reason.replace(/^customer\s+/i, '').trim();
  return r ? r[0].toUpperCase() + r.slice(1) : 'Needs a person';
}

export default function ConversationList({
  className,
  list,
  items,
  paidByConv,
  mode,
  onMode,
  waiting,
  selectedId,
  viewSearch,
  q,
  onQ,
  clearQ,
  channel,
  onChannel,
  agentName,
}) {
  const filtered = Boolean(q.trim() || channel);
  const headingRef = usePageFocus();

  const tabs = [
    { value: '', label: 'All' },
    { value: 'human', label: 'Needs you', count: waiting },
    { value: 'ai', label: agentName },
    { value: 'closed', label: 'Closed' },
  ];

  const groups = mode
    ? [{ key: mode, items: items || [] }]
    : [
        { key: 'human', label: 'Needs you', items: (items || []).filter((c) => c.mode === 'human') },
        { key: 'ai', label: `${agentName} is handling`, items: (items || []).filter((c) => c.mode === 'ai') },
        { key: 'closed', label: 'Closed', items: (items || []).filter((c) => c.mode !== 'human' && c.mode !== 'ai') },
      ].filter((g) => g.items.length);
  const flat = groups.flatMap((g) => g.items);

  // Keep the open chat in view (e.g. after moving with j / k past the visible rows).
  const listRef = useRef(null);
  const selectedIndex = flat.findIndex((c) => c._id === selectedId);
  useEffect(() => {
    if (selectedIndex >= 0) listRef.current?.scrollIntoView({ index: selectedIndex, behavior: 'auto' });
  }, [selectedIndex]);

  return (
    <section
      aria-label="Conversations"
      className={cn(className, 'w-full shrink-0 flex-col border-r border-border bg-surface md:w-80')}
    >
      {/* ── Header ── */}
      <div className="shrink-0 space-y-3 border-b border-border px-4 pt-5 pb-3">
        <div className="flex items-center justify-between gap-2">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="text-heading font-bold tracking-tight text-primary outline-none"
          >
            Inbox
          </h1>
          <Menu
            trigger={(props) => (
              <button
                {...props}
                type="button"
                aria-label={channel ? `Filter: ${channel}` : 'Filter by channel'}
                title="Filter by channel"
                className={cn(
                  'icon-btn relative size-8 rounded-control border border-border',
                  channel && 'border-accent text-primary'
                )}
              >
                <ListFilter size={15} aria-hidden="true" />
                {channel && (
                  <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-accent" aria-hidden="true" />
                )}
              </button>
            )}
            items={CHANNEL_OPTIONS.map((o) => ({
              label: o.label,
              checked: channel === o.value,
              onClick: () => onChannel(o.value),
            }))}
          />
        </div>

        <label className="flex h-10 items-center gap-2 rounded-xs border border-border bg-bg px-3 transition-colors focus-within:border-accent focus-within:bg-surface focus-within:shadow-[0_0_0_3px_var(--accent-subtle-border)]">
          <Search size={15} className="shrink-0 text-icon" aria-hidden="true" />
          <input
            id="global-search"
            type="search"
            aria-label="Search name or message"
            placeholder="Search name or message"
            value={q}
            onChange={(e) => onQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                clearQ();
                e.currentTarget.blur();
              }
            }}
            className="min-w-0 flex-1 bg-transparent text-meta text-primary outline-none placeholder:text-tertiary [&::-webkit-search-cancel-button]:hidden"
          />
        </label>

        <div
          role="tablist"
          aria-label="Conversation views"
          className="flex rounded-control border border-border bg-bg p-0.5"
        >
          {tabs.map((t) => {
            const active = mode === t.value;
            return (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onMode(t.value)}
                className={cn(
                  'focus-ring flex h-7 min-w-0 flex-1 items-center justify-center gap-1 truncate rounded-[8px] px-1.5 text-caption font-medium whitespace-nowrap transition-colors',
                  active ? 'bg-surface text-primary shadow-xs' : 'text-secondary hover:text-primary'
                )}
              >
                <span className="truncate">{t.label}</span>
                {t.count > 0 && <span className="font-semibold text-warning-text tabular-nums">{t.count}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── List ── */}
      {flat.length > 0 ? (
        <GroupedVirtuoso
          ref={listRef}
          className="min-h-0 flex-1"
          aria-label="Conversation list"
          groupCounts={groups.map((g) => g.items.length)}
          computeItemKey={(i) => flat[i]?._id ?? i}
          increaseViewportBy={{ top: 400, bottom: 400 }}
          groupContent={(gi) =>
            groups[gi].label ? (
              // Solid background so rows slide underneath the stuck heading.
              <h2 className="bg-surface px-4 pt-4 pb-2 text-caption font-semibold tracking-wide text-tertiary uppercase">
                {groups[gi].label}
              </h2>
            ) : (
              <div className="h-2 bg-surface" aria-hidden="true" />
            )
          }
          itemContent={(i) => {
            const c = flat[i];
            return (
              <div className="px-2 pb-1">
                <Row
                  c={c}
                  selected={c._id === selectedId}
                  viewSearch={viewSearch}
                  paid={paidByConv[c._id]}
                  agentName={agentName}
                />
              </div>
            );
          }}
          components={{ Footer: ListBottom }}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {!items && !list.error && <ListSkeleton />}

          {list.error && !items && (
            <EmptyState
              size="sm"
              icon={RotateCw}
              title="Couldn't load conversations"
              hint="Check your connection and try again."
              action={
                <Button size="sm" icon={RotateCw} onClick={list.reload}>
                  Try again
                </Button>
              }
            />
          )}

          {items?.length === 0 &&
            (filtered ? (
              <EmptyState
                size="sm"
                icon={Search}
                title="No matches"
                hint="Try a different name or message."
                action={
                  <Button
                    size="sm"
                    onClick={() => {
                      clearQ();
                      onChannel('');
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : mode === 'human' ? (
              <EmptyState
                size="sm"
                icon={CircleCheck}
                tone="good"
                title="All caught up"
                hint={`Nobody is waiting for you. ${agentName} is handling every chat.`}
              />
            ) : (
              <EmptyState
                size="sm"
                icon={MessagesSquare}
                title="No conversations yet"
                hint="Customer messages will appear here."
              />
            ))}
        </div>
      )}
    </section>
  );
}

/** Space under the last conversation. */
function ListBottom() {
  return <div className="h-2" aria-hidden="true" />;
}

function Row({ c, selected, viewSearch, paid, agentName }) {
  const name = c.customer?.name || c.customer?.phone || 'Customer';
  const needsYou = c.mode === 'human';
  const fromAgent = c.lastMessageSender === 'ai';
  const preview = c.lastMessagePreview ? `${fromAgent ? `${agentName}: ` : ''}${c.lastMessagePreview}` : '—';

  return (
    <Link
      to={`/inbox/${c._id}${viewSearch}`}
      aria-current={selected ? 'page' : undefined}
      aria-label={`${name}${needsYou ? ', needs you' : paid ? ', paid' : ''}${c.unread ? `, ${c.unread} unread` : ''}`}
      className={cn(
        'focus-ring relative flex gap-3 rounded-control border px-3 py-2.5 transition-colors duration-(--dur-fast)',
        needsYou
          ? 'border-warning-border bg-warning-subtle hover:border-warning'
          : selected
            ? 'border-transparent bg-accent-subtle'
            : 'border-transparent hover:bg-surface-hover'
      )}
    >
      {/* The open chat gets a navy edge on the left. */}
      {selected && (
        <span aria-hidden="true" className="absolute inset-y-1.5 -left-0.5 w-[3px] rounded-full bg-accent" />
      )}
      <Avatar name={name} seed={c.customer?._id} channel={c.channel} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span
            className={cn(
              'truncate text-meta text-primary',
              c.unread > 0 || needsYou ? 'font-semibold' : 'font-medium'
            )}
          >
            {name}
          </span>
          <span className="shrink-0 text-caption text-tertiary tabular-nums">{timeAgo(c.lastMessageAt)}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <span className={cn('min-w-0 flex-1 truncate text-meta', c.unread > 0 ? 'text-primary' : 'text-secondary')}>
            {preview}
          </span>
          {c.unread > 0 && !needsYou && (
            <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-accent px-1.5 text-caption leading-none font-semibold text-on-accent tabular-nums">
              {c.unread}
            </span>
          )}
          {paid && !needsYou && !(c.unread > 0) && (
            <span className="shrink-0 rounded-full bg-success-subtle px-2 py-0.5 text-caption font-semibold text-success-text">
              Paid
            </span>
          )}
        </div>
        {needsYou && (
          <span className="mt-1.5 inline-flex rounded-chip border border-warning-border bg-surface px-1.5 py-0.5 text-caption font-medium text-warning-text">
            {reasonTag(c.handoffReason)}
          </span>
        )}
      </div>
    </Link>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-1 p-2 pt-4" role="status" aria-label="Loading conversations">
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-2.5">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-2/5" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}
