import { Link } from 'react-router-dom';
import { ChevronDown, CircleCheck, FlaskConical, ListFilter, MessagesSquare, RotateCw, Search, X } from 'lucide-react';
import { money, timeAgo } from '../../lib/hooks';
import { Avatar, Button, EmptyState, Menu, Skeleton } from '../../components/ui';
import { Badge } from '@/components/shadcn/badge';
import { ChannelLogo } from '../../components/ChannelBadge';
import { cn } from '@/lib/utils';
import { aiTypingFromList } from './helpers';
import { DEMO } from '../../lib/api';
import { usePageFocus } from '../../lib/usePageFocus';
import SetupChecklist from '../../components/SetupChecklist';

const SHOW_TEST_TOOL = DEMO || import.meta.env.DEV;

const VIEW_TITLES = { '': 'All conversations', human: 'Needs you', ai: 'AI handling', closed: 'Closed' };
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
  searchOpen,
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
  const closeSearch = () => {
    setQ('');
    setSearchOpen(false);
  };

  return (
    <section aria-label="Conversations" className={cn(className, 'w-full shrink-0 flex-col border-r border-border bg-surface md:w-80')}>
      {/* Header */}
      <div className="border-b border-border px-3 pt-3 pb-2">
        <div className="flex h-9 items-center gap-2 pl-1">
          {searchOpen ? (
            <div className="field-shell flex h-9 flex-1 items-center gap-2 px-3">
              <Search size={15} className="shrink-0 text-icon" aria-hidden="true" />
              <input
                ref={searchRef}
                autoFocus
                type="search"
                aria-label="Search conversations"
                className="min-w-0 flex-1 bg-transparent text-sm text-primary outline-none placeholder:text-tertiary [&::-webkit-search-cancel-button]:hidden"
                placeholder="Search name or message"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    closeSearch();
                    e.currentTarget.blur();
                  }
                }}
              />
              <button type="button" onClick={closeSearch} className="icon-btn-sm -mr-2" aria-label="Close search">
                <X size={14} />
              </button>
            </div>
          ) : (
            <>
              <h1 ref={headingRef} tabIndex={-1} className="truncate text-body-lg font-semibold tracking-tight outline-none">
                {VIEW_TITLES[mode] || VIEW_TITLES['']}
              </h1>
              {items && (
                <Badge variant="secondary" className="tabular-nums text-tertiary">
                  {items.length}
                </Badge>
              )}
              <button type="button" onClick={() => setSearchOpen(true)} className="icon-btn ml-auto" title="Search (/)" aria-label="Search conversations">
                <Search size={17} />
              </button>
            </>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between">
          <Menu
            align="left"
            trigger={(props) => (
              <button {...props} type="button" className="btn-tertiary btn-sm -ml-1 gap-1 px-2" aria-label={`Sort: ${SORTS.find((s) => s.key === sort)?.label}`}>
                {SORTS.find((s) => s.key === sort)?.label}
                <ChevronDown size={14} aria-hidden="true" className="text-icon" />
              </button>
            )}
            items={[{ heading: 'Sort by' }, ...SORTS.map((s) => ({ label: s.label, checked: sort === s.key, onClick: () => setSort(s.key) }))]}
          />
          <Menu
            trigger={(props) => (
              <button {...props} type="button" className={cn('icon-btn', channel && 'bg-surface-active text-primary')} aria-label={channel ? `Filter: ${channel}` : 'Filter by channel'}>
                <ListFilter size={16} />
              </button>
            )}
            items={[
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
      </div>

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
                    closeSearch();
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

        {items?.length > 0 && (
          <ul className="space-y-0.5 p-2">
            {items.map((c) => (
              <li key={c._id}>
                <Row c={c} mode={mode} selected={c._id === selectedId} viewSearch={viewSearch} typing={aiTypingFromList(c, agentOn)} unpaid={unpaidByConv[c._id]} agentName={agentName} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* The test tool is for demos and development only; real businesses never see it. Shortcuts are a desktop affordance. */}
      <div className={cn('h-11 items-center border-t border-border px-2', SHOW_TEST_TOOL ? 'flex' : 'hidden md:flex')}>
        {SHOW_TEST_TOOL && (
          <button type="button" onClick={onTest} className="btn-tertiary btn-sm px-2">
            <FlaskConical size={14} aria-hidden="true" /> Test as a customer
          </button>
        )}
        <button type="button" onClick={onShortcuts} className="btn-tertiary btn-sm ml-auto hidden px-2 md:inline-flex">
          Shortcuts <kbd className="kbd">?</kbd>
        </button>
      </div>
    </section>
  );
}

/**
 * The status line of a row, shown only when it says something worth knowing
 * (typing, needs you, unpaid link, closed). Ordinary AI chats get no label.
 */
function hasLabel(c, typing, unpaid, mode) {
  return typing || c.mode === 'human' || unpaid || (c.mode === 'closed' && mode !== 'closed');
}

function Label({ c, typing, unpaid, agentName }) {
  if (typing) return <span className="block truncate text-caption text-tertiary italic">{agentName} is typing…</span>;
  if (c.mode === 'human')
    return (
      <Badge variant="outline" className="h-5 border-warning-border bg-warning-subtle text-warning-text">
        Needs you
      </Badge>
    );
  if (unpaid)
    return (
      <span className="block truncate text-caption text-secondary">
        Awaiting payment · <span className="tabular-nums">{money(unpaid.total, unpaid.currency)}</span>
      </span>
    );
  return <span className="block truncate text-caption text-tertiary">Closed</span>;
}

function Row({ c, selected, viewSearch, typing, unpaid, agentName, mode }) {
  const name = c.customer?.name || c.customer?.phone || 'Customer';
  const unread = c.unread > 0;
  return (
    <Link
      to={`/inbox/${c._id}${viewSearch}`}
      aria-current={selected ? 'page' : undefined}
      aria-label={`${name}${unread ? `, ${c.unread} unread` : ''}${c.mode === 'human' ? ', needs you' : ''}`}
      className={cn('focus-ring flex gap-3 rounded-lg px-3 py-3 transition-colors duration-(--dur-fast)', selected ? 'bg-surface-active' : 'hover:bg-surface-hover')}
    >
      <Avatar name={name} seed={c.customer?._id} channel={c.channel} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={cn('truncate text-sm text-primary', unread ? 'font-semibold' : 'font-medium')}>{name}</span>
          <span className={cn('ml-auto shrink-0 text-caption tabular-nums', unread ? 'font-medium text-primary' : 'text-tertiary')}>{timeAgo(c.lastMessageAt)}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <p className={cn('min-w-0 flex-1 truncate text-meta', unread ? 'text-primary' : 'text-tertiary')}>{c.lastMessagePreview || '—'}</p>
          {unread && (
            <span className="grid h-4.5 min-w-4.5 shrink-0 place-items-center rounded-full bg-accent px-1 text-caption leading-none font-semibold text-on-accent tabular-nums" aria-hidden="true">
              {c.unread > 9 ? '9+' : c.unread}
            </span>
          )}
        </div>
        {hasLabel(c, typing, unpaid, mode) && (
          <div className="mt-1.5">
            <Label c={c} typing={typing} unpaid={unpaid} agentName={agentName} />
          </div>
        )}
      </div>
    </Link>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-0.5 p-2" role="status" aria-label="Loading conversations">
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} className="flex gap-3 px-3 py-3">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2 pt-1">
            <Skeleton className="h-3 w-2/5" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}
