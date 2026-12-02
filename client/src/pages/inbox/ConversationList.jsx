import { Link } from 'react-router-dom';
import { CircleCheck, ListFilter, MessagesSquare, Plus, RotateCw, Search, X } from 'lucide-react';
import { money, timeAgo } from '../../lib/hooks';
import { Avatar, Button, EmptyState, Menu, Skeleton } from '../../components/ui';
import { ChannelLogo } from '../../components/ChannelBadge';
import { cn } from '@/lib/utils';
import { aiTypingFromList } from './helpers';
import { DEMO } from '../../lib/api';
import { usePageFocus } from '../../lib/usePageFocus';
import SetupChecklist from '../../components/SetupChecklist';

const SHOW_TEST_TOOL = DEMO || import.meta.env.DEV;

const VIEW_TITLES = { '': 'All conversations', human: 'Needs you', ai: 'AI handling', closed: 'Closed' };
// Sections of the "All" view, in display order (inbox/index.jsx orders items the same way).
const SECTIONS = [
  { mode: 'human', label: 'Needs you' },
  { mode: 'ai', label: 'AI handling' },
  { mode: 'closed', label: 'Closed' },
];
const SORTS = [
  { key: 'newest', label: 'Newest' },
  { key: 'oldest', label: 'Oldest' },
  { key: 'unread', label: 'Unread first' },
  { key: 'human', label: 'Needs you first' },
];
const CHANNELS = [
  { key: '', label: 'All channels' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'instagram', label: 'Instagram' },
];

export default function ConversationList({
  className,
  list,
  items,
  unpaidByConv,
  sort,
  setSort,
  setSearchOpen,
  mode,
  selectedId,
  viewSearch,
  q,
  setQ,
  searchRef,
  channel,
  setChannel,
  agentName,
  agentOn,
  onTest,
  onShortcuts,
}) {
  const filtered = Boolean(q.trim() || channel);
  const headingRef = usePageFocus();
  const clearSearch = () => {
    setQ('');
    setSearchOpen(false);
  };

  // "All" view: grouped into sections. A specific view (?mode=) is one section of its own.
  const sections = items
    ? mode
      ? [{ mode, label: VIEW_TITLES[mode], rows: items }]
      : SECTIONS.map((s) => ({ ...s, rows: items.filter((c) => (c.mode || 'ai') === s.mode) })).filter((s) => s.rows.length)
    : [];

  return (
    <section aria-label="Conversations" className={cn(className, 'w-full shrink-0 flex-col border-r border-border bg-surface-sunken md:w-80')}>
      {/* The page heading stays for screen readers and focus; the sections act as the visible title. */}
      <h1 ref={headingRef} tabIndex={-1} className="sr-only">
        {VIEW_TITLES[mode] || VIEW_TITLES['']}
      </h1>

      {/* Top: search + filter, then the demo-only test button. */}
      <div className="space-y-3 px-3 pt-3 pb-3">
        <div className="flex items-center gap-2">
          <label className="field-shell flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl pr-1.5 pl-3">
            <Search size={16} className="shrink-0 text-icon" aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              aria-label="Search conversations"
              className="min-w-0 flex-1 bg-transparent text-sm text-primary outline-none placeholder:text-tertiary [&::-webkit-search-cancel-button]:hidden"
              placeholder={items ? `Search ${items.length} conversation${items.length === 1 ? '' : 's'}` : 'Search conversations'}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  clearSearch();
                  e.currentTarget.blur();
                }
              }}
            />
            {q ? (
              <button type="button" onClick={clearSearch} className="icon-btn-sm" aria-label="Clear search">
                <X size={14} />
              </button>
            ) : (
              <kbd className="kbd hidden bg-surface shadow-xs md:inline-grid">/</kbd>
            )}
          </label>
          <Menu
            trigger={(props) => (
              <button
                {...props}
                type="button"
                className="tap focus-ring relative grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-surface text-secondary shadow-xs transition-colors hover:text-primary"
                aria-label={channel ? `Filter and sort (filtered by ${channel})` : 'Filter and sort'}
              >
                <ListFilter size={17} />
                {channel && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent ring-2 ring-surface" aria-hidden="true" />}
              </button>
            )}
            items={[
              { heading: 'Sort by' },
              ...SORTS.map((s) => ({ label: s.label, checked: sort === s.key, onClick: () => setSort(s.key) })),
              { heading: 'Channel' },
              ...CHANNELS.map((c) => ({
                label: c.label,
                leading: c.key ? <ChannelLogo channel={c.key} size={15} /> : <MessagesSquare size={16} aria-hidden="true" />,
                checked: channel === c.key,
                onClick: () => setChannel(c.key),
              })),
            ]}
          />
        </div>

        {/* The test tool is for demos and development only; real businesses never see it. */}
        {SHOW_TEST_TOOL && (
          <button
            type="button"
            onClick={onTest}
            className="tap focus-ring flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-linear-to-b from-(--orange-500) to-accent text-sm font-semibold text-on-accent shadow-sm ring-1 ring-accent-hover/40 transition-[filter] ring-inset hover:brightness-105 active:brightness-95"
          >
            <Plus size={16} strokeWidth={2.5} aria-hidden="true" /> Test as a customer
          </button>
        )}
      </div>
      <div className="mx-3 h-px bg-border" aria-hidden="true" />

      {/* Rows */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {mode === '' && !filtered && items && <SetupChecklist hasConversations={items.length > 0} />}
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
              icon={Search}
              title="No matches"
              hint="Try a different name or message, or another channel."
              action={
                <Button
                  onClick={() => {
                    clearSearch();
                    setChannel('');
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : mode === 'human' ? (
            <EmptyState icon={CircleCheck} tone="good" title="All caught up" hint={`Nobody is waiting for you. ${agentName} is handling every chat.`} />
          ) : mode === 'ai' ? (
            <EmptyState icon={MessagesSquare} title={`${agentName} isn't handling any chats`} hint="New customer messages will show up here." />
          ) : mode === 'closed' ? (
            <EmptyState icon={CircleCheck} title="No closed conversations" hint="Chats you close are kept here." />
          ) : (
            <EmptyState
              icon={MessagesSquare}
              title="No conversations yet"
              hint={SHOW_TEST_TOOL ? 'Connect WhatsApp or Instagram, or send a test message to see how it works.' : 'Connect WhatsApp or Instagram and customer messages will appear here.'}
              action={
                SHOW_TEST_TOOL ? (
                  <Button variant="primary" onClick={onTest}>
                    Send a test message
                  </Button>
                ) : (
                  <Link to="/settings" className="btn-primary">
                    Connect a channel
                  </Link>
                )
              }
              secondary={
                SHOW_TEST_TOOL && (
                  <Link to="/settings" className="btn-tertiary">
                    Connect a channel
                  </Link>
                )
              }
            />
          ))}

        {sections.map((s) => (
          <section key={s.mode} aria-label={`${s.label}, ${s.rows.length}`} className="px-2 pt-4 pb-1">
            <div className="flex items-center justify-between px-3 pb-2 text-meta text-tertiary">
              <h2>{s.label}</h2>
              <span className="tabular-nums">{s.rows.length}</span>
            </div>
            <ul className="space-y-0.5">
              {s.rows.map((c) => (
                <li key={c._id}>
                  <Row c={c} selected={c._id === selectedId} viewSearch={viewSearch} typing={aiTypingFromList(c, agentOn)} unpaid={unpaidByConv[c._id]} agentName={agentName} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {/* Shortcuts are a desktop affordance. */}
      <div className="hidden h-11 items-center border-t border-border px-2 md:flex">
        <button type="button" onClick={onShortcuts} className="btn-tertiary btn-sm ml-auto px-2">
          Shortcuts <kbd className="kbd">?</kbd>
        </button>
      </div>
    </section>
  );
}

/** The second line of a row: what's happening, or else the latest message. */
function Subtitle({ c, typing, unpaid, agentName, unread }) {
  if (typing) return <span className="text-tertiary italic">{agentName} is typing…</span>;
  if (unpaid)
    return (
      <span className="text-accent-text">
        Awaiting payment · <span className="tabular-nums">{money(unpaid.total, unpaid.currency)}</span>
      </span>
    );
  return <span className={unread ? 'text-secondary' : 'text-tertiary'}>{c.lastMessagePreview || '—'}</span>;
}

function Row({ c, selected, viewSearch, typing, unpaid, agentName }) {
  const name = c.customer?.name || c.customer?.phone || 'Customer';
  const unread = c.unread > 0;
  return (
    <Link
      to={`/inbox/${c._id}${viewSearch}`}
      aria-current={selected ? 'page' : undefined}
      aria-label={`${name}${unread ? `, ${c.unread} unread` : ''}${c.mode === 'human' ? ', needs you' : ''}`}
      className={cn(
        'focus-ring flex items-center gap-3 rounded-xl px-3 py-2.5 transition-[background-color,box-shadow] duration-(--dur-fast)',
        selected ? 'bg-surface shadow-sm ring-1 ring-border' : 'hover:bg-surface-active/70'
      )}
    >
      <Avatar name={name} seed={c.customer?._id} channel={c.channel} size="md" />
      <div className="min-w-0 flex-1">
        <div className={cn('truncate text-body text-primary', unread ? 'font-semibold' : 'font-medium')}>{name}</div>
        <div className="mt-0.5 truncate text-meta">
          <Subtitle c={c} typing={typing} unpaid={unpaid} agentName={agentName} unread={unread} />
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5 self-stretch py-0.5">
        {unread ? (
          <span className="grid h-4.5 min-w-4.5 place-items-center rounded-full bg-accent px-1 text-caption leading-none font-semibold text-on-accent tabular-nums" aria-hidden="true">
            {c.unread > 9 ? '9+' : c.unread}
          </span>
        ) : (
          <span className="h-4.5" aria-hidden="true" />
        )}
        <span className={cn('text-caption tabular-nums', unread ? 'font-medium text-primary' : 'text-tertiary')}>{timeAgo(c.lastMessageAt)}</span>
      </div>
    </Link>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-1 p-2 pt-4" role="status" aria-label="Loading conversations">
      <Skeleton className="mx-3 mb-3 h-3 w-24" />
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-2.5">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-2/5" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}
