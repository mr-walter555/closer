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
  CreditCard,
  Ellipsis,
  Hand,
  Info,
  Link2,
  Lock,
  RotateCw,
  ShoppingBag,
  Sparkles,
  User,
} from 'lucide-react';
import { useApi } from '../../lib/api';
import { money, timeAgo, useFetch } from '../../lib/hooks';
import { Avatar, Button, Drawer, EmptyState, Menu, Skeleton, initials } from '../../components/ui';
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

export default function Thread({ id, initialUnread = 0, onChange, backTo, agentName, agentOn, shortcutsPaused }) {
  const api = useApi();
  const { data, reload, error } = useFetch(`/conversations/${id}`, { interval: 3000 });
  const [busy, setBusy] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const [pending, setPending] = useState([]); // optimistic messages not yet confirmed by the server
  const [showCustomer, setShowCustomer] = useState(false); // slide-over on screens without the docked panel
  const [openOrderId, setOpenOrderId] = useState(null);
  // How many messages were unread when the chat was opened — fixed for this visit, so the
  // "New" divider stays put even after the chat is marked read.
  const [unreadAtOpen] = useState(initialUnread);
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
      <div className="grid flex-1 place-items-center bg-surface-sunken">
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
  const lastInboundAt = c.lastInboundAt || messages.filter((m) => m.direction === 'inbound').at(-1)?.createdAt;

  return (
    <div className="flex min-w-0 flex-1 animate-fade-in">
      <section className="flex min-w-0 flex-1 flex-col" aria-label={`Conversation with ${name}`}>
        <header className="relative z-10 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-surface px-4">
          <Link to={backTo} className="icon-btn -ml-2 md:hidden" aria-label="Back to inbox">
            <ArrowLeft size={18} />
          </Link>
          <Avatar name={name} seed={c.customer?._id} channel={c.channel} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-body font-semibold">{name}</h1>
              {/* Keyed by mode so a change re-mounts it and cross-fades. */}
              <Badge key={c.mode} variant="outline" className={cn('h-5 shrink-0 animate-fade-in gap-1.5', modeBadge)}>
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

        <DealStrip customer={c.customer} orders={orders} onOpenOrder={(o) => setOpenOrderId(o._id)} />

        <Messages
          messages={all}
          orders={orders}
          agentName={agentName}
          customerName={name}
          channel={c.channel}
          typing={typing}
          unreadAtOpen={unreadAtOpen}
          onOpenOrder={(o) => setOpenOrderId(o._id)}
        />

        <Composer
          data={data}
          mode={c.mode}
          channel={c.channel}
          lastInboundAt={lastInboundAt}
          agentName={agentName}
          busy={busy}
          onTakeOver={takeOver}
          onSend={send}
          onPaymentLink={() => setShowPay(true)}
          inputRef={replyRef}
        />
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

/* ─────────────── Deal strip ─────────────── */

/**
 * One line under the header: what this customer is buying and what we know about them.
 * Built from data the thread already has (orders + facts the AI saved). Hidden when empty.
 */
function DealStrip({ customer, orders, onOpenOrder }) {
  const facts = (customer?.facts || []).slice(0, 3);
  const byNewest = [...(orders || [])].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const order = byNewest.find((o) => o.status === 'pending_payment') || byNewest[0];
  if (!order && !facts.length) return null;

  const first = order?.items?.[0];
  const more = (order?.items?.length || 0) - 1;
  const when = order && (order.status === 'paid' && order.paidAt ? `paid ${timeAgo(order.paidAt)}` : `sent ${timeAgo(order.createdAt)}`);

  return (
    <div className="flex h-10 shrink-0 items-center gap-3 overflow-x-auto border-b border-border bg-surface px-4 text-meta whitespace-nowrap">
      {order && (
        <button
          type="button"
          onClick={() => onOpenOrder(order)}
          className="focus-ring -mx-1.5 flex h-7 shrink-0 items-center gap-2 rounded-md px-1.5 transition-colors duration-(--dur-fast) hover:bg-surface-hover"
          aria-label={`Latest order: ${money(order.total, order.currency)}. Open order`}
        >
          <ShoppingBag size={14} className="text-icon" aria-hidden="true" />
          <span className="max-w-48 truncate font-medium text-primary">
            {first ? `${first.quantity > 1 ? `${first.quantity}× ` : ''}${first.name}` : 'Order'}
            {more > 0 && <span className="text-tertiary"> +{more}</span>}
          </span>
          <span className="font-semibold tabular-nums">{money(order.total, order.currency)}</span>
          <OrderStatus status={order.status} />
          {when && <span className="text-tertiary">{when === 'sent now' ? 'just now' : when}</span>}
        </button>
      )}
      {order && facts.length > 0 && <span className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />}
      {facts.map((f) => (
        <Badge key={f.key} variant="secondary" className="shrink-0 font-normal text-secondary">
          <span className="text-tertiary first-letter:uppercase">{f.key.replace(/_/g, ' ')}:</span> <span className="font-medium text-primary">{f.value}</span>
        </Badge>
      ))}
    </div>
  );
}

/* ─────────────── Messages ─────────────── */

const URL_RE = /(https?:\/\/\S+)/g;
const GROUP_GAP = 5 * 60000;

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

const isEvent = (m) => Boolean(m.kind) || m.sender === 'system' || m.direction === 'system';
/** Two bubbles belong to one group when the same party sent them on the same day within 5 minutes. */
const sameGroup = (a, b) =>
  a && b && !isEvent(a) && !isEvent(b) && a.sender === b.sender && a.direction === b.direction && dayKey(a.createdAt) === dayKey(b.createdAt) && Math.abs(new Date(b.createdAt) - new Date(a.createdAt)) < GROUP_GAP;

function Messages({ messages, orders, agentName, customerName, channel, typing, unreadAtOpen, onOpenOrder }) {
  const scroller = useRef(null);
  const first = useRef(true);
  const nearBottom = useRef(true);
  const seen = useRef(messages.length);
  const [unseen, setUnseen] = useState(0);

  // Payments become events in the timeline ("₦18,500 paid ✓"), placed at the time they were paid.
  const events = (orders || []).filter((o) => o.paidAt).map((o) => ({ _id: `paid-${o._id}`, kind: 'paid', createdAt: o.paidAt, text: `${money(o.total, o.currency)} paid` }));
  const timeline = [...messages, ...events].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  // Everything present on first render is history: no entrance animation for it.
  const initialIds = useRef(null);
  if (initialIds.current === null) initialIds.current = new Set(timeline.map((m) => m._id));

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

  // "New" divider: above the oldest of the messages that were unread when the chat opened.
  let newFromId = null;
  if (unreadAtOpen > 0) {
    let count = 0;
    for (let i = timeline.length - 1; i >= 0; i--) {
      if (timeline[i].direction === 'inbound' && ++count === unreadAtOpen) {
        newFromId = timeline[i]._id;
        break;
      }
    }
  }

  if (!messages.length)
    return (
      <div className="grid flex-1 place-items-center bg-surface-sunken">
        <EmptyState size="sm" icon={Info} title="No messages yet" hint="Messages from this customer will appear here." />
      </div>
    );

  // Name the AI only when it takes over the speaking turn from your team (or starts the chat),
  // not above every reply.
  let lastOutSender = null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={scroller} onScroll={onScroll} className="bg-dots flex-1 overflow-y-auto bg-surface-sunken px-4 pt-2 pb-6 sm:px-8" role="log" aria-live="polite" aria-label="Messages">
        <div className="mx-auto max-w-3xl">
          {timeline.map((m, i) => {
            const prev = timeline[i - 1];
            const next = timeline[i + 1];
            const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
            const isNew = !initialIds.current.has(m._id);
            const isOut = m.direction === 'outbound' && m.sender !== 'system';
            const showAgent = isOut && m.sender === 'ai' && lastOutSender !== 'ai';
            if (isOut) lastOutSender = m.sender;
            return (
              <Fragment key={m._id}>
                {newDay && <DayLabel date={m.createdAt} />}
                {m._id === newFromId && <NewDivider />}
                {isEvent(m) ? (
                  <EventChip m={m} animate={isNew} />
                ) : (
                  <Bubble
                    m={m}
                    withPrev={!newDay && sameGroup(prev, m)}
                    withNext={sameGroup(m, next)}
                    showAgent={showAgent}
                    orders={orders}
                    agentName={agentName}
                    customerName={customerName}
                    ticks={receipts}
                    receipt={m._id === lastOutId}
                    animate={isNew}
                    onOpenOrder={onOpenOrder}
                  />
                )}
              </Fragment>
            );
          })}
          {typing && <TypingBubble agentName={agentName} />}
        </div>
      </div>
      {unseen > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
          <button type="button" onClick={() => toBottom()} className="btn-secondary btn-sm pointer-events-auto animate-pop-in rounded-full shadow-md">
            {unseen === 1 ? '1 new message' : `${unseen} new messages`}
            <ArrowDown size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Day label that sticks to the top of the list while you scroll through that day. */
function DayLabel({ date }) {
  return (
    <div className="sticky top-2 z-[5] my-4 flex justify-center">
      <span className="rounded-full border border-border bg-surface/90 px-3 py-0.5 text-caption font-medium text-secondary shadow-xs backdrop-blur">{dayLabel(date)}</span>
    </div>
  );
}

function NewDivider() {
  return (
    <div className="my-4 flex items-center gap-3 text-caption font-semibold text-primary" role="separator" aria-label="New messages start here">
      <span className="h-px flex-1 bg-accent/30" aria-hidden="true" />
      New
      <span className="h-px flex-1 bg-accent/30" aria-hidden="true" />
    </div>
  );
}

/** Picks an icon for a server event message from its wording. */
function eventIcon(m) {
  if (m.kind === 'paid') return CircleCheck;
  const t = (m.text || '').toLowerCase();
  if (/clos/.test(t)) return CircleCheck;
  if (/pay|paid|link/.test(t)) return CreditCard;
  if (/back to|resum|\bai\b/.test(t)) return Sparkles;
  if (/hand|took over|take over|human|team|you/.test(t)) return Hand;
  return Info;
}

/** The moments that matter (handoffs, payments, closing) as centred chips, so the log reads like a story. */
function EventChip({ m, animate }) {
  const Icon = eventIcon(m);
  const paid = m.kind === 'paid';
  return (
    <div className={cn('my-4 flex justify-center', animate && 'animate-message-in')}>
      <span
        className={cn(
          'inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-caption shadow-xs',
          paid ? 'border-success-border bg-success-subtle font-medium text-success-text' : 'border-border bg-surface text-secondary'
        )}
      >
        <Icon size={13} className="shrink-0" aria-hidden="true" />
        <span className="truncate">{m.text}</span>
        <span className={paid ? 'opacity-70' : 'text-tertiary'}>· {time(m.createdAt)}</span>
      </span>
    </div>
  );
}

function AgentLabel({ agentName }) {
  return <div className="mb-1 pr-9 text-right text-caption text-tertiary">{agentName} · AI</div>;
}

/* Small avatars mark the three parties: the customer (initials), the AI (sparkle), your team (person). */
function SpeakerAvatar({ who, customerName }) {
  const base = 'grid size-6 shrink-0 place-items-center rounded-full';
  if (who === 'customer')
    return (
      <span className={cn(base, 'bg-surface-active text-caption leading-none font-semibold tracking-tight text-secondary')} aria-hidden="true">
        {initials(customerName)}
      </span>
    );
  if (who === 'ai')
    return (
      <span className={cn(base, 'border border-border bg-surface text-primary shadow-xs')} aria-hidden="true">
        <Sparkles size={12} />
      </span>
    );
  return (
    <span className={cn(base, 'bg-accent text-on-accent')} aria-hidden="true">
      <User size={12} />
    </span>
  );
}

function TypingBubble({ agentName }) {
  return (
    <div className="mt-4 flex animate-message-in items-end justify-end gap-2" role="status" aria-label={`${agentName} is typing`}>
      <div className="flex h-9 items-center gap-1 rounded-2xl rounded-br-xs bg-surface-active px-4">
        <span className="typing-dot size-1.5 rounded-full bg-icon" />
        <span className="typing-dot size-1.5 rounded-full bg-icon" />
        <span className="typing-dot size-1.5 rounded-full bg-icon" />
      </div>
      <SpeakerAvatar who="ai" />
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

// Customer: outlined on the canvas. AI: soft grey. Your team: solid accent.
const BUBBLE = {
  customer: 'border border-border bg-surface text-primary shadow-xs',
  ai: 'bg-surface-active text-primary',
  team: 'bg-accent text-on-accent',
};

function Bubble({ m, withPrev, withNext, showAgent, orders, agentName, customerName, ticks, receipt, animate, onOpenOrder }) {
  const mine = m.direction === 'outbound';
  const ai = mine && m.sender === 'ai';
  const sending = m.status === 'sending';
  const failed = m.status === 'failed';
  const who = !mine ? 'customer' : ai ? 'ai' : 'team';

  // Pull out payment links that match a known order; they render as cards.
  const urls = (m.text || '').match(URL_RE) || [];
  const cards = urls.map((u) => orders?.find((o) => o.paymentUrl && o.paymentUrl === u)).filter(Boolean);
  let text = m.text || '';
  for (const o of cards) text = text.replace(o.paymentUrl, '');
  if (cards.length) text = text.replace(/:?\s+[—–-]\s+/g, ' — ').replace(/[\s:—–-]+$/, '').replace(/\s{2,}/g, ' ').trim();

  // Entrance: your own message travels up from the composer (once, while sending); anything else rises in.
  // Your team's later copies (the server's confirmed version, or a failed state) never re-animate.
  const entrance = sending ? 'animate-message-send' : animate && who !== 'team' ? 'animate-message-in' : '';

  // Bubble corners follow the group: tight where bubbles touch, a small "tail" on the last one.
  const shape = mine
    ? cn('rounded-2xl', withPrev && 'rounded-tr-md', withNext ? 'rounded-br-md' : 'rounded-br-xs')
    : cn('rounded-2xl', withPrev && 'rounded-tl-md', withNext ? 'rounded-bl-md' : 'rounded-bl-xs');

  const showTick = ticks && mine && !sending && !failed;
  const stamp = (
    <span className="inline-flex shrink-0 items-center gap-1 self-center text-caption text-tertiary tabular-nums opacity-0 transition-opacity duration-(--dur-fast) group-focus-within:opacity-100 group-hover:opacity-100">
      {showTick && <Tick status={m.status} />}
      {time(m.createdAt)}
    </span>
  );

  // The avatar sits beside the last bubble of a group; earlier ones keep its space so edges line up.
  const avatar = withNext ? <span className="w-6 shrink-0" aria-hidden="true" /> : <SpeakerAvatar who={who} customerName={customerName} />;
  const side = mine ? 'justify-end' : 'justify-start';

  return (
    <div className={cn(withPrev ? 'mt-0.5' : 'mt-4', entrance)}>
      {showAgent && <AgentLabel agentName={agentName} />}
      {text && (
        <div className={cn('group flex items-end gap-2', side)}>
          {!mine && avatar}
          {mine && stamp}
          <div className={cn('max-w-[78%] px-4 py-2 text-body transition-opacity duration-(--dur-fast) sm:max-w-[65%]', BUBBLE[who], shape, sending && 'opacity-60')}>
            <p className="break-words whitespace-pre-wrap">{linkify(text, who === 'team')}</p>
          </div>
          {!mine && stamp}
          {mine && avatar}
        </div>
      )}
      {/* Payment links render as their own card under the message, never boxed inside the bubble. */}
      {cards.map((o) => (
        <div key={o._id} className={cn('flex gap-2', side, text && 'mt-2')}>
          {!mine && <span className="w-6 shrink-0" aria-hidden="true" />}
          <PaymentCard order={o} onOpen={() => onOpenOrder(o)} />
          {mine && <span className="w-6 shrink-0" aria-hidden="true" />}
        </div>
      ))}
      {(failed || sending) && <div className={cn('mt-1 pr-9 text-right text-caption', failed ? 'font-medium text-danger-text' : 'text-tertiary')}>{failed ? 'Not delivered' : 'Sending…'}</div>}
      {receipt && STATUS_WORD[m.status] && (
        <div className="mt-1 flex items-center justify-end gap-1 pr-9 text-caption text-tertiary">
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
  const paid = order.status === 'paid';

  // Pulse green once when this card turns paid while you're looking at it.
  const prevStatus = useRef(order.status);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (prevStatus.current !== 'paid' && order.status === 'paid') setFlash(true);
    prevStatus.current = order.status;
  }, [order.status]);

  return (
    <div
      onAnimationEnd={() => setFlash(false)}
      className={cn('w-72 max-w-full overflow-hidden rounded-xl border bg-surface text-primary shadow-sm transition-colors duration-(--dur-slow)', paid ? 'border-success-border' : 'border-border', flash && 'animate-paid-flash')}
    >
      <button
        type="button"
        onClick={onOpen}
        className="focus-ring block w-full px-4 pt-4 pb-3 text-left transition-colors duration-(--dur-fast) hover:bg-surface-hover"
        aria-label={`View order ${order.paymentReference}, ${money(order.total, order.currency)}`}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-caption text-tertiary">
            {paid ? <CircleCheck size={13} className="text-success" aria-hidden="true" /> : <Link2 size={13} aria-hidden="true" />}
            {paid ? 'Paid' : 'Payment link'}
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

/** Turns URLs into links. On the solid accent bubble links keep the bubble's text colour. */
function linkify(text = '', onAccent) {
  return text.split(URL_RE).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noreferrer" className={cn('underline underline-offset-2', onAccent ? 'text-on-accent' : 'text-accent-text')}>
        {part}
      </a>
    ) : (
      part
    )
  );
}

/* ─────────────── Composer ─────────────── */

const DAY = 24 * 3600 * 1000;

/** WhatsApp only allows free-form replies within 24h of the customer's last message. */
function ReplyWindow({ lastInboundAt }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const left = new Date(lastInboundAt).getTime() + DAY - now;
  if (!(left > 0)) return null;
  const h = Math.floor(left / 3600000);
  const m = Math.floor((left % 3600000) / 60000);
  return (
    <span
      className={cn('inline-flex items-center gap-1 tabular-nums', left < 3600000 ? 'font-medium text-warning-text' : 'text-tertiary')}
      title="WhatsApp lets businesses reply freely for 24 hours after the customer's last message."
    >
      <Clock size={13} aria-hidden="true" />
      {h > 0 ? `${h}h ${m}m` : `${m}m`} left to reply
    </span>
  );
}

function Composer({ data, mode, channel, lastInboundAt, agentName, busy, onTakeOver, onSend, onPaymentLink, inputRef }) {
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

  const showWindow = channel === 'whatsapp' && lastInboundAt;
  const showBar = mode === 'ai' || showWindow;

  return (
    <footer className="border-t border-border bg-surface pb-safe">
      <div className="mx-auto max-w-3xl p-3">
        {/* State bar: says who's in charge right where you're about to type. */}
        {showBar && (
          <div className="mb-2 flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 px-1 text-meta">
            {mode === 'ai' && (
              <>
                <span className="flex items-center gap-1.5 text-secondary">
                  <Sparkles size={14} className="text-icon" aria-hidden="true" />
                  {agentName} is handling this chat
                </span>
                <button type="button" onClick={onTakeOver} disabled={busy} className="btn-tertiary btn-sm h-7 gap-1.5 px-2 text-primary">
                  Take over <kbd className="kbd">T</kbd>
                </button>
              </>
            )}
            {showWindow && (
              <span className="ml-auto">
                <ReplyWindow lastInboundAt={lastInboundAt} />
              </span>
            )}
          </div>
        )}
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
      <div className="flex-1 space-y-3 bg-surface-sunken p-6">
        <Skeleton className="h-10 w-1/2 rounded-2xl" />
        <Skeleton className="ml-auto h-14 w-2/5 rounded-2xl" />
        <Skeleton className="h-10 w-1/3 rounded-2xl" />
        <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
      </div>
    </div>
  );
}
