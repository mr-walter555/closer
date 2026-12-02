import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Check,
  CheckCheck,
  CircleAlert,
  CircleCheck,
  CircleUser,
  Clock,
  Copy,
  Ellipsis,
  Hand,
  Info,
  Link2,
  Lock,
  RotateCw,
  Sparkles,
} from 'lucide-react';
import { useApi } from '../../lib/api';
import { money, useFetch } from '../../lib/hooks';
import { Avatar, Button, Drawer, EmptyState, Menu, Skeleton } from '../../components/ui';
import { Badge } from '@/components/shadcn/badge';
import { cn } from '@/lib/utils';
import { toast } from '../../components/Toast';
import CustomerPanel, { CustomerDetails, OrderStatus } from './CustomerPanel';
import PaymentLinkModal from './PaymentLinkModal';
import OrderModal from './OrderModal';
import { aiTypingFromThread, isTypingTarget } from './helpers';
import { formatPhone } from '../../lib/format';

// [label, dot colour, badge classes]
const MODE_TEXT = {
  ai: ['AI replying', 'bg-success', 'text-secondary'],
  human: ['Needs you', 'bg-warning', 'border-warning-border bg-warning-subtle text-warning-text'],
  closed: ['Closed', 'bg-icon-muted', 'text-tertiary'],
};

export default function Thread({ id, onChange, backTo, agentName, agentOn, shortcutsPaused }) {
  const api = useApi();
  const { data, reload, error } = useFetch(`/conversations/${id}`, { interval: 3000 });
  const [busy, setBusy] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const [pending, setPending] = useState([]); // optimistic messages not yet confirmed by the server
  const [showCustomer, setShowCustomer] = useState(false); // slide-over on screens without the docked panel
  const [openOrderId, setOpenOrderId] = useState(null);
  const replyRef = useRef(null);
  const keys = useRef({}); // latest shortcut handlers, filled in below once data has loaded

  useEffect(() => {
    api(`/conversations/${id}/read`, { method: 'POST' }).then(onChange).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Thread shortcuts: R reply, T take over / hand back, E close.
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      const k = keys.current;
      if (k.paused || !k.ready || document.querySelector('[role="dialog"]')) return;
      if (e.key === 'r') {
        e.preventDefault();
        replyRef.current?.focus();
      } else if (e.key === 't') {
        e.preventDefault();
        k.toggle();
      } else if (e.key === 'e' && k.mode !== 'closed') {
        e.preventDefault();
        k.close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (error && !data)
    return (
      <div className="grid flex-1 place-items-center bg-surface">
        <EmptyState
          icon={CircleAlert}
          title="Couldn't load this conversation"
          hint={`Check your connection and try again. (${error.message})`}
          action={
            <Button icon={RotateCw} onClick={reload}>
              Try again
            </Button>
          }
        />
      </div>
    );
  if (!data) return <ThreadSkeleton />;

  const { conversation: c, messages, orders } = data;
  const name = c.customer?.name || c.customer?.phone || 'Customer';

  const act = async (fn, failMsg) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      onChange();
    } catch (e) {
      toast.error(`${failMsg}. ${e.message}`);
    } finally {
      setBusy(false);
    }
  };
  const setMode = (mode, extra, failMsg) => act(() => api(`/conversations/${id}/mode`, { method: 'POST', body: { mode, ...extra } }), failMsg);

  // Optimistic send: show the bubble right away, confirm (or mark failed) when the server answers.
  const send = async (text) => {
    const tmp = { _id: `tmp-${Date.now()}`, direction: 'outbound', sender: 'human', text, createdAt: new Date().toISOString(), status: 'sending' };
    setPending((p) => [...p, tmp]);
    try {
      await api(`/conversations/${id}/messages`, { method: 'POST', body: { text } });
      await reload();
      onChange();
      setPending((p) => p.filter((m) => m._id !== tmp._id));
    } catch {
      setPending((p) => p.map((m) => (m._id === tmp._id ? { ...m, status: 'failed' } : m)));
      toast.error("Your message wasn't sent", {
        action: {
          label: 'Try again',
          onClick: () => {
            setPending((p) => p.filter((m) => m._id !== tmp._id));
            send(text);
          },
        },
      });
    }
  };

  const takeOver = () => setMode('human', undefined, "Couldn't take over this chat");
  const handBack = () => setMode('ai', { replyNow: true }, `Couldn't hand this chat back to ${agentName}`);
  const close = () => setMode('closed', undefined, "Couldn't close this chat");
  keys.current = { ready: true, paused: shortcutsPaused || showPay || busy, mode: c.mode, toggle: c.mode === 'ai' ? takeOver : handBack, close };

  const phone = c.channel === 'whatsapp' ? formatPhone(c.customer?.phone) : '';
  const [modeLabel, modeDot, modeBadge] = MODE_TEXT[c.mode] || MODE_TEXT.closed;
  const all = [...messages, ...pending];
  const typing = aiTypingFromThread(c.mode, all, agentOn);

  return (
    <div className="flex min-w-0 flex-1 animate-fade-in">
      <section className="flex min-w-0 flex-1 flex-col" aria-label={`Conversation with ${name}`}>
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border bg-surface px-4">
          <Link to={backTo} className="icon-btn -ml-2 md:hidden" aria-label="Back to inbox">
            <ArrowLeft size={18} />
          </Link>
          <Avatar name={name} seed={c.customer?._id} channel={c.channel} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-body font-semibold">{name}</h1>
              <Badge variant="outline" className={cn('h-5 shrink-0 gap-1.5', modeBadge)}>
                <span className={cn('size-1.5 rounded-full', modeDot)} aria-hidden="true" />
                {modeLabel}
              </Badge>
            </div>
            <p className="mt-0.5 truncate text-caption text-tertiary">{c.channel === 'whatsapp' ? `WhatsApp${phone ? ` · ${phone}` : ''}` : 'Instagram DM'}</p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button type="button" onClick={() => setShowCustomer(true)} className="icon-btn lg:hidden" aria-label="Customer details">
              <CircleUser size={18} />
            </button>
            {c.mode === 'ai' ? (
              <Button size="sm" icon={Hand} loading={busy} onClick={takeOver} title="Take over (T)">
                Take over
              </Button>
            ) : (
              <Button size="sm" icon={Sparkles} loading={busy} onClick={handBack} title="Hand back to AI (T)">
                Let {agentName} reply
              </Button>
            )}
            <Menu
              trigger={(props) => (
                <button {...props} type="button" className="icon-btn" aria-label="More actions">
                  <Ellipsis size={18} />
                </button>
              )}
              items={[
                { label: 'Send payment link', icon: Link2, onClick: () => setShowPay(true), hidden: !data.canReply },
                {
                  label: 'Copy phone number',
                  icon: Copy,
                  hidden: !phone,
                  onClick: () =>
                    navigator.clipboard.writeText(phone).then(
                      () => toast.success('Phone number copied'),
                      () => toast.error("Couldn't copy the phone number. Your browser blocked clipboard access.")
                    ),
                },
                { label: 'Close conversation', icon: CircleCheck, onClick: close, hidden: c.mode === 'closed' },
              ]}
            />
          </div>
        </header>

        <Messages messages={all} orders={orders} agentName={agentName} channel={c.channel} typing={typing} onOpenOrder={(o) => setOpenOrderId(o._id)} />

        <Composer data={data} mode={c.mode} agentName={agentName} onSend={send} onPaymentLink={() => setShowPay(true)} inputRef={replyRef} />
      </section>

      <CustomerPanel conversation={c} orders={orders} agentName={agentName} onSaved={reload} onOpenOrder={(o) => setOpenOrderId(o._id)} />

      {showCustomer && (
        <Drawer title="Customer" onClose={() => setShowCustomer(false)}>
          <CustomerDetails
            conversation={c}
            orders={orders}
            agentName={agentName}
            onSaved={reload}
            onOpenOrder={(o) => {
              setShowCustomer(false);
              setOpenOrderId(o._id);
            }}
          />
        </Drawer>
      )}

      {/* Look the order up by id so its status stays live while the modal is open. */}
      {openOrderId && orders.find((o) => o._id === openOrderId) && (
        <OrderModal order={orders.find((o) => o._id === openOrderId)} agentName={agentName} onClose={() => setOpenOrderId(null)} />
      )}

      {showPay && (
        <PaymentLinkModal
          conversationId={id}
          onClose={() => setShowPay(false)}
          onDone={() => {
            setShowPay(false);
            toast.success('Payment link sent');
            reload();
            onChange();
          }}
        />
      )}
    </div>
  );
}

/* ─────────────── Messages ─────────────── */

const URL_RE = /(https?:\/\/\S+)/g;

function dayKey(d) {
  return new Date(d).toDateString();
}
function dayLabel(d) {
  const date = new Date(d);
  if (date.toDateString() === new Date().toDateString()) return 'Today';
  if (date.toDateString() === new Date(Date.now() - 86400000).toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'short' });
}
const time = (d) => new Date(d).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' });

function Messages({ messages, orders, agentName, channel, typing, onOpenOrder }) {
  const scroller = useRef(null);
  const first = useRef(true);
  const nearBottom = useRef(true);
  const seen = useRef(messages.length);
  const [unseen, setUnseen] = useState(0);

  const toBottom = (behavior = 'smooth') => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    setUnseen(0);
  };

  // Follow new messages only if the reader is already at the bottom (or sent the message
  // themselves). Otherwise leave their place alone and offer a "New messages" pill.
  useLayoutEffect(() => {
    const added = messages.length - seen.current;
    seen.current = messages.length;
    const mineLast = messages.at(-1)?.direction === 'outbound' && messages.at(-1)?.sender !== 'ai';
    if (first.current || nearBottom.current || mineLast) toBottom(first.current ? 'auto' : 'smooth');
    else if (added > 0) setUnseen((n) => n + added);
    first.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, typing]);

  const onScroll = () => {
    const el = scroller.current;
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (nearBottom.current && unseen) setUnseen(0);
  };

  // Delivery status is only reported by WhatsApp. Show it in words under the latest
  // confirmed outbound message; older ones get ticks next to their hover timestamp.
  const receipts = channel === 'whatsapp';
  let lastOutId = null;
  if (receipts) {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.direction === 'outbound' && m.sender !== 'system') {
        if (m.status !== 'sending' && m.status !== 'failed') lastOutId = m._id;
        break;
      }
    }
  }

  if (!messages.length)
    return (
      <div className="grid flex-1 place-items-center bg-surface">
        <EmptyState size="sm" icon={Info} title="No messages yet" hint="Messages from this customer will appear here." />
      </div>
    );

  // Name the AI only when it takes over the speaking turn from your team (or starts the chat),
  // not above every reply.
  let lastOutSender = null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
    <div ref={scroller} onScroll={onScroll} className="flex-1 overflow-y-auto bg-surface px-4 py-6 sm:px-8" role="log" aria-live="polite" aria-label="Messages">
      <div className="mx-auto max-w-3xl">
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
          const grouped = !newDay && prev && prev.sender === m.sender && new Date(m.createdAt) - new Date(prev.createdAt) < 5 * 60000;
          const isOut = m.direction === 'outbound' && m.sender !== 'system';
          const showAgent = isOut && m.sender === 'ai' && lastOutSender !== 'ai';
          if (isOut) lastOutSender = m.sender;
          return (
            <Fragment key={m._id}>
              {newDay && (
                <div className="my-6 flex items-center gap-3 text-caption font-medium text-tertiary">
                  <span className="h-px flex-1 bg-border-subtle" aria-hidden="true" />
                  {dayLabel(m.createdAt)}
                  <span className="h-px flex-1 bg-border-subtle" aria-hidden="true" />
                </div>
              )}
              <Bubble m={m} grouped={grouped} showAgent={showAgent} orders={orders} agentName={agentName} ticks={receipts} receipt={m._id === lastOutId} onOpenOrder={onOpenOrder} />
            </Fragment>
          );
        })}
        {typing && <TypingBubble agentName={agentName} />}
      </div>
    </div>
      {unseen > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
          <button type="button" onClick={() => toBottom()} className="btn-secondary btn-sm pointer-events-auto animate-pop-in shadow-md">
            {unseen === 1 ? '1 new message' : `${unseen} new messages`}
            <ArrowDown size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

function AgentLabel({ agentName }) {
  return <div className="mb-1 pr-1 text-right text-caption text-tertiary">{agentName} · AI</div>;
}

function TypingBubble({ agentName }) {
  return (
    <div className="mt-4 flex justify-end" role="status" aria-label={`${agentName} is typing`}>
      <div className="flex h-9 items-center gap-1 rounded-2xl rounded-br-md bg-surface-active px-4">
        <span className="typing-dot h-1.5 w-1.5 rounded-full bg-icon" />
        <span className="typing-dot h-1.5 w-1.5 rounded-full bg-icon" />
        <span className="typing-dot h-1.5 w-1.5 rounded-full bg-icon" />
      </div>
    </div>
  );
}

const STATUS_WORD = { queued: 'Queued', sent: 'Sent', delivered: 'Delivered', read: 'Read' };

function Tick({ status, className = '' }) {
  if (status === 'read') return <CheckCheck size={14} className={className} aria-label="Read" />;
  if (status === 'delivered') return <CheckCheck size={14} className={className} aria-label="Delivered" />;
  if (status === 'queued') return <Clock size={12} className={className} aria-label="Queued" />;
  if (status === 'sent') return <Check size={14} className={className} aria-label="Sent" />;
  return null;
}

// Customer: outlined. AI: soft grey. Your team: solid accent (near-black / near-white in dark).
const BUBBLE = {
  customer: 'border border-border bg-surface text-primary rounded-bl-md shadow-xs',
  ai: 'bg-surface-active text-primary rounded-br-md',
  team: 'bg-accent text-on-accent rounded-br-md',
};

function Bubble({ m, grouped, showAgent, orders, agentName, ticks, receipt, onOpenOrder }) {
  if (m.sender === 'system' || m.direction === 'system') {
    return (
      <p className="my-6 text-center text-caption text-tertiary">
        {m.text} · {time(m.createdAt)}
      </p>
    );
  }

  const mine = m.direction === 'outbound';
  const ai = mine && m.sender === 'ai';
  const sending = m.status === 'sending';
  const failed = m.status === 'failed';

  // Pull out payment links that match a known order; they render as cards.
  const urls = (m.text || '').match(URL_RE) || [];
  const cards = urls.map((u) => orders?.find((o) => o.paymentUrl && o.paymentUrl === u)).filter(Boolean);
  let text = m.text || '';
  for (const o of cards) text = text.replace(o.paymentUrl, '');
  if (cards.length) text = text.replace(/:?\s+[—–-]\s+/g, ' — ').replace(/[\s:—–-]+$/, '').replace(/\s{2,}/g, ' ').trim();

  const showTick = ticks && mine && !sending && !failed;
  const stamp = (
    <span className="inline-flex shrink-0 items-center gap-1 self-center text-caption tabular-nums text-tertiary opacity-0 transition-opacity duration-(--dur-fast) group-hover:opacity-100 group-focus-within:opacity-100">
      {showTick && <Tick status={m.status} />}
      {time(m.createdAt)}
    </span>
  );

  const side = mine ? 'justify-end' : 'justify-start';

  return (
    <div className={grouped ? 'mt-1' : 'mt-4'}>
      {showAgent && <AgentLabel agentName={agentName} />}
      {text && (
        <div className={`group flex items-end gap-2 ${side}`}>
          {mine && stamp}
          <div className={cn('max-w-[78%] rounded-2xl px-4 py-2 text-body transition-opacity duration-(--dur-fast) sm:max-w-[65%]', BUBBLE[!mine ? 'customer' : ai ? 'ai' : 'team'], sending && 'opacity-60')}>
            <p className="whitespace-pre-wrap break-words">{linkify(text, mine && !ai)}</p>
          </div>
          {!mine && stamp}
        </div>
      )}
      {/* Payment links render as their own card under the message, never boxed inside the bubble. */}
      {cards.map((o) => (
        <div key={o._id} className={`flex ${side} ${text ? 'mt-2' : ''}`}>
          <PaymentCard order={o} onOpen={() => onOpenOrder(o)} />
        </div>
      ))}
      {(failed || sending) && <div className={`mt-1 pr-1 text-right text-caption ${failed ? 'font-medium text-danger-text' : 'text-tertiary'}`}>{failed ? 'Not delivered' : 'Sending…'}</div>}
      {receipt && STATUS_WORD[m.status] && (
        <div className="mt-1 flex items-center justify-end gap-1 pr-1 text-caption text-tertiary">
          <Tick status={m.status} />
          {STATUS_WORD[m.status]}
          {m.status === 'read' && m.updatedAt && ` · ${time(m.updatedAt)}`}
        </div>
      )}
    </div>
  );
}

function PaymentCard({ order, onOpen }) {
  const items = order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ');
  return (
    <div className="w-72 max-w-full overflow-hidden rounded-xl border border-border bg-surface text-primary shadow-sm">
      <button
        type="button"
        onClick={onOpen}
        className="focus-ring block w-full px-4 pt-4 pb-3 text-left transition-colors duration-(--dur-fast) hover:bg-surface-hover"
        aria-label={`View order ${order.paymentReference}, ${money(order.total, order.currency)}`}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-caption text-tertiary">
            <Link2 size={13} aria-hidden="true" /> Payment link
          </span>
          <OrderStatus status={order.status} />
        </div>
        <div className="mt-1 text-title font-semibold tabular-nums">{money(order.total, order.currency)}</div>
        <div className="mt-1 truncate text-meta text-secondary" title={items}>
          {items}
        </div>
      </button>
      <a
        href={order.paymentUrl}
        target="_blank"
        rel="noreferrer"
        className="focus-ring flex h-10 items-center justify-between border-t border-border bg-surface-sunken px-4 text-meta font-medium text-secondary transition-colors duration-(--dur-fast) hover:bg-surface-hover hover:text-primary"
      >
        Open checkout
        <ArrowUpRight size={14} aria-hidden="true" />
      </a>
    </div>
  );
}

/** Turns URLs into links. On the solid accent bubble links stay white; elsewhere they use the accent. */
function linkify(text = '', onAccent) {
  return text.split(URL_RE).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noreferrer" className={`underline underline-offset-2 ${onAccent ? 'text-on-accent' : 'text-accent-text'}`}>
        {part}
      </a>
    ) : (
      part
    )
  );
}

/* ─────────────── Composer ─────────────── */

function Composer({ data, mode, agentName, onSend, onPaymentLink, inputRef }) {
  const [text, setText] = useState('');
  const localRef = useRef(null);
  const ref = inputRef || localRef;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text, ref]);

  if (!data.canReply) {
    return (
      <footer className="border-t border-border bg-surface pb-safe">
        <div className="p-3">
          <div className="mx-auto flex max-w-3xl items-start gap-2 rounded-xl border border-border bg-surface-sunken p-3 text-meta text-secondary">
            <span className="flex h-5 items-center">
              <Lock size={16} className="text-icon" aria-hidden="true" />
            </span>
            {data.replyBlockedReason}
          </div>
        </div>
      </footer>
    );
  }

  const submit = (e) => {
    e?.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  };

  return (
    <footer className="border-t border-border bg-surface pb-safe">
      <div className="mx-auto max-w-3xl p-3">
        <form onSubmit={submit} className="field-shell flex items-end gap-2 rounded-2xl p-1.5">
          <button type="button" onClick={onPaymentLink} className="icon-btn rounded-full" aria-label="Send a payment link" title="Send a payment link">
            <Link2 size={17} />
          </button>
          <label htmlFor="reply" className="sr-only">
            Reply to customer
          </label>
          <textarea
            id="reply"
            ref={ref}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) submit(e);
              else if (e.key === 'Escape') e.currentTarget.blur();
            }}
            placeholder={mode === 'ai' ? `Reply as yourself. ${agentName} steps back when you send.` : 'Write a reply…'}
            className="max-h-40 min-h-8 flex-1 resize-none bg-transparent px-1 py-1 text-body leading-6 text-primary outline-none placeholder:text-tertiary"
          />
          <button type="submit" disabled={!text.trim()} className="btn-primary size-8 rounded-full px-0" aria-label="Send">
            <ArrowUp size={16} strokeWidth={2.5} />
          </button>
        </form>
        {data.humanAgentTag && <p className="mt-2 px-1 text-caption text-secondary">It's been over 24 hours, so your reply will go out with Instagram's Human Agent tag (allowed up to 7 days).</p>}
      </div>
    </footer>
  );
}

function ThreadSkeleton() {
  return (
    <div className="flex min-w-0 flex-1 flex-col" role="status" aria-label="Loading conversation">
      <div className="flex h-16 items-center gap-3 border-b border-border bg-surface px-4">
        <Skeleton className="size-10 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
      <div className="flex-1 space-y-3 bg-surface p-6">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="ml-auto h-14 w-2/5" />
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="ml-auto h-10 w-1/2" />
      </div>
    </div>
  );
}
