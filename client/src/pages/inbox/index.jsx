import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { MessagesSquare } from '@/lib/icons';
import { useFetch } from '../../lib/hooks';
import { EmptyState } from '../../components/ui';
import ConversationList from './ConversationList';
import Thread from './Thread';
import ShortcutsModal from './ShortcutsModal';
import { isTypingTarget } from './helpers';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

const VIEW_PAGE_TITLES = { '': 'Inbox', human: 'Needs you', ai: 'AI handling', closed: 'Closed' };

// In the "All" tab the list is grouped: Needs you, then the AI's chats, then closed ones.
const GROUP_ORDER = { human: 0, ai: 1, closed: 2 };
const time = (d) => (d ? new Date(d).getTime() : 0);
const newestFirst = (a, b) => time(b.lastMessageAt) - time(a.lastMessageAt);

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
  const [params, setParams] = useSearchParams();
  const mode = params.get('mode') || '';
  // Search: typed in the list's box, or arriving as /inbox?q=… from the Dashboard.
  const urlQ = params.get('q');
  const [q, setQ] = useState(urlQ || '');
  useEffect(() => {
    setQ(urlQ || '');
  }, [urlQ]);
  const query = useDebounced(q.trim());
  const clearQ = () => {
    setQ('');
    if (params.has('q')) {
      const next = new URLSearchParams(params);
      next.delete('q');
      setParams(next, { replace: true });
    }
  };
  const [channel, setChannel] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);

  const qs = new URLSearchParams({
    ...(mode && { mode }),
    ...(channel && { channel }),
    ...(query && { q: query }),
  }).toString();
  const list = useFetch(`/conversations${qs ? `?${qs}` : ''}`, { interval: 4000 });
  const business = useFetch('/business', { interval: 30000 });
  const allOrders = useFetch('/orders', { interval: 30000 });
  const agentName = business.data?.agent?.displayName || 'AI';
  const agentOn = Boolean(business.data?.agent?.enabled);

  // Conversations whose most recent order is paid — they get a "Paid" tag in the list.
  const paidByConv = useMemo(() => {
    const latest = {};
    for (const o of allOrders.data || []) {
      const cid = typeof o.conversation === 'object' ? o.conversation?._id : o.conversation;
      if (cid && (!latest[cid] || new Date(o.createdAt) > new Date(latest[cid].createdAt))) latest[cid] = o;
    }
    const map = {};
    for (const [cid, o] of Object.entries(latest)) if (o.status === 'paid' || o.status === 'fulfilled') map[cid] = true;
    return map;
  }, [allOrders.data]);

  // The list in the order it's shown (grouped in "All"); J/K follow the same order.
  const items = useMemo(() => {
    if (!list.data) return null;
    const sorted = [...list.data].sort(newestFirst);
    if (mode) return sorted;
    return sorted.sort((a, b) => (GROUP_ORDER[a.mode] ?? 3) - (GROUP_ORDER[b.mode] ?? 3) || newestFirst(a, b));
  }, [list.data, mode]);

  // Tab title and the "Needs you" tab count: how many chats are waiting for a person.
  const waiting = useFetch('/conversations?mode=human', { interval: 15000 }).data?.length || 0;
  useDocumentTitle(VIEW_PAGE_TITLES[mode] || 'Inbox', waiting);

  // Keep the current tab (?mode=) when moving between list and thread.
  const viewSearch = mode ? `?mode=${mode}` : '';
  const setMode = (m) => navigate(`/inbox${id ? `/${id}` : ''}${m ? `?mode=${m}` : ''}`);

  // Page-level shortcuts: J/K move through the list, / searches, ? shows help.
  const latest = useRef({});
  latest.current = { items: items || [], id, viewSearch, modalOpen: helpOpen };
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      const { items, id: current, viewSearch: vs, modalOpen } = latest.current;
      if (modalOpen || document.querySelector('[role="dialog"]')) return; // any modal open (e.g. payment link)
      if (e.key === '?') {
        e.preventDefault();
        setHelpOpen(true);
      } else if (e.key === '/') {
        const box = document.getElementById('global-search');
        if (box) {
          e.preventDefault();
          box.focus();
          box.select();
        }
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
        paidByConv={paidByConv}
        mode={mode}
        onMode={setMode}
        waiting={waiting}
        selectedId={id}
        viewSearch={viewSearch}
        q={q}
        onQ={setQ}
        clearQ={clearQ}
        channel={channel}
        onChannel={setChannel}
        agentName={agentName}
      />

      {id ? (
        <Thread
          key={id}
          id={id}
          initialUnread={items?.find((c) => c._id === id)?.unread || 0}
          onChange={list.reload}
          backTo={`/inbox${viewSearch}`}
          agentName={agentName}
          agentOn={agentOn}
          shortcutsPaused={helpOpen}
        />
      ) : (
        <div className="hidden flex-1 place-items-center bg-bg md:grid">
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

      {helpOpen && <ShortcutsModal onClose={() => setHelpOpen(false)} />}
    </div>
  );
}
