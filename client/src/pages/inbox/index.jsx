import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { MessagesSquare } from 'lucide-react';
import { useFetch } from '../../lib/hooks';
import { EmptyState } from '../../components/ui';
import ConversationList from './ConversationList';
import Thread from './Thread';
import SimulatorModal from './SimulatorModal';
import ShortcutsModal from './ShortcutsModal';
import { isTypingTarget } from './helpers';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

const VIEW_PAGE_TITLES = { '': 'Inbox', human: 'Needs you', ai: 'AI handling', closed: 'Closed' };

const time = (d) => (d ? new Date(d).getTime() : 0);
function sortConversations(list, sort) {
  const newest = (a, b) => time(b.lastMessageAt) - time(a.lastMessageAt);
  const sorted = [...list];
  if (sort === 'oldest') sorted.sort((a, b) => -newest(a, b));
  else if (sort === 'unread') sorted.sort((a, b) => (b.unread > 0) - (a.unread > 0) || newest(a, b));
  else if (sort === 'human') sorted.sort((a, b) => (b.mode === 'human') - (a.mode === 'human') || newest(a, b));
  else sorted.sort(newest);
  return sorted;
}

function useDebounced(value, ms = 200) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function Inbox() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const mode = params.get('mode') || '';
  const [channel, setChannel] = useState('');
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim());
  const [sort, setSort] = useState('newest');
  const [searchOpen, setSearchOpen] = useState(false);
  const [simOpen, setSimOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const searchRef = useRef(null);

  const qs = new URLSearchParams({ ...(mode && { mode }), ...(channel && { channel }), ...(query && { q: query }) }).toString();
  const list = useFetch(`/conversations${qs ? `?${qs}` : ''}`, { interval: 4000 });
  const business = useFetch('/business', { interval: 30000 });
  const unpaid = useFetch('/orders?status=pending_payment', { interval: 10000 });
  const agentName = business.data?.agent?.displayName || 'AI';
  const agentOn = Boolean(business.data?.agent?.enabled);

  // Latest unpaid payment link per conversation, for the row label line.
  const unpaidByConv = useMemo(() => {
    const map = {};
    for (const o of unpaid.data || []) {
      const cid = typeof o.conversation === 'object' ? o.conversation?._id : o.conversation;
      if (cid && (!map[cid] || new Date(o.createdAt) > new Date(map[cid].createdAt))) map[cid] = o;
    }
    return map;
  }, [unpaid.data]);

  // In the "All" view the list is shown in sections (Needs you, AI handling, Closed), so order the
  // items the same way: J/K then move through conversations in the order you see them.
  const items = useMemo(() => {
    if (!list.data) return null;
    const sorted = sortConversations(list.data, sort);
    if (mode) return sorted;
    const rank = { human: 0, ai: 1, closed: 2 };
    return sorted.map((c, i) => [c, i]).sort((a, b) => (rank[a[0].mode] ?? 1) - (rank[b[0].mode] ?? 1) || a[1] - b[1]).map(([c]) => c);
  }, [list.data, sort, mode]);

  // Tab title: the current view, prefixed with how many chats are waiting for a person.
  const waiting = useFetch('/conversations?mode=human', { interval: 15000 }).data?.length || 0;
  useDocumentTitle(VIEW_PAGE_TITLES[mode] || 'Inbox', waiting);

  // Keep the current view (?mode=) when moving between list and thread.
  const viewSearch = mode ? `?mode=${mode}` : '';

  // Page-level shortcuts: J/K move through the list, / searches, ? shows help.
  const latest = useRef({});
  latest.current = { items: items || [], id, viewSearch, modalOpen: simOpen || helpOpen };
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      const { items, id: current, viewSearch: vs, modalOpen } = latest.current;
      if (modalOpen || document.querySelector('[role="dialog"]')) return; // any modal open (e.g. payment link)
      if (e.key === '?') {
        e.preventDefault();
        setHelpOpen(true);
      } else if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => searchRef.current?.focus(), 0);
      } else if ((e.key === 'j' || e.key === 'k') && items.length) {
        e.preventDefault();
        const idx = items.findIndex((c) => c._id === current);
        const next = idx === -1 ? 0 : Math.min(items.length - 1, Math.max(0, idx + (e.key === 'j' ? 1 : -1)));
        if (items[next] && items[next]._id !== current) navigate(`/inbox/${items[next]._id}${vs}`);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  return (
    <div className="flex min-h-0 flex-1">
      <ConversationList
        className={id ? 'hidden md:flex' : 'flex'}
        list={list}
        items={items}
        unpaidByConv={unpaidByConv}
        sort={sort}
        setSort={setSort}
        searchOpen={searchOpen}
        setSearchOpen={setSearchOpen}
        mode={mode}
        selectedId={id}
        viewSearch={viewSearch}
        q={q}
        setQ={setQ}
        searchRef={searchRef}
        channel={channel}
        setChannel={setChannel}
        agentName={agentName}
        agentOn={agentOn}
        onTest={() => setSimOpen(true)}
        onShortcuts={() => setHelpOpen(true)}
      />

      {id ? (
        <Thread key={id} id={id} initialUnread={items?.find((c) => c._id === id)?.unread || 0} onChange={list.reload} backTo={`/inbox${viewSearch}`} agentName={agentName} agentOn={agentOn} shortcutsPaused={simOpen || helpOpen} />
      ) : (
        <div className="hidden flex-1 place-items-center bg-surface md:grid">
          <EmptyState
            icon={MessagesSquare}
            title="Pick a conversation"
            hint={
              <>
                Choose a chat on the left, or press <kbd className="kbd">J</kbd> to open the first one.
              </>
            }
          />
        </div>
      )}

      {simOpen && <SimulatorModal onClose={() => setSimOpen(false)} onSent={list.reload} viewSearch={viewSearch} />}
      {helpOpen && <ShortcutsModal onClose={() => setHelpOpen(false)} />}
    </div>
  );
}
