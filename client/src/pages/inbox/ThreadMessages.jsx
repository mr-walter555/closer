import { useEffect, useRef, useState } from 'react';
import { GroupedVirtuoso } from 'react-virtuoso';
import { ArrowDown, ArrowUpRight, CircleCheck, CreditCard, Hand, Info, Link2, Sparkles } from '@/lib/icons';
import { money } from '../../lib/hooks';
import { Button, EmptyState } from '../../components/ui';
import { cn } from '@/lib/utils';
import { OrderStatus } from './CustomerPanel';

/* ─────────────── Deal strip ─────────────── */

const STAGES = ['Asked', 'Quoted', 'Link sent', 'Paid'];

/**
 * Where this sale stands: Asked → Quoted (we've told them a price) → Link sent → Paid.
 * Shown under the header whenever the chat is about a product or has an order.
 */
export function DealStrip({ product, order, messages }) {
  if (!product && !order) return null;
  const quoted = messages.some((m) => m.direction === 'outbound' && /₦\s?\d/.test(m.text || ''));
  const stage = order ? (order.status === 'paid' || order.status === 'fulfilled' ? 3 : 2) : quoted ? 1 : 0;
  const title = product?.name || order?.items?.[0]?.name;

  return (
    <div className="flex h-11 shrink-0 items-center gap-4 overflow-x-auto border-b border-border bg-surface px-4 whitespace-nowrap">
      <span className="text-meta font-semibold text-primary">{title}</span>
      <ol aria-label="Sale progress" className="flex items-center gap-1.5 text-caption">
        {STAGES.map((s, i) => (
          <li key={s} className="flex items-center gap-1.5">
            {i > 0 && (
              <span aria-hidden="true" className={cn('h-px w-4', i <= stage ? 'bg-success' : 'bg-border-strong')} />
            )}
            <span
              aria-current={i === stage ? 'step' : undefined}
              className={cn(
                i === stage
                  ? 'rounded-full bg-accent-subtle px-2 py-0.5 font-semibold text-primary'
                  : i < stage
                    ? 'font-medium text-success-text'
                    : 'text-tertiary'
              )}
            >
              {s}
            </span>
          </li>
        ))}
      </ol>
      {order && (
        <span className="ml-auto text-meta font-semibold text-primary tabular-nums">
          {money(order.total, order.currency)}
        </span>
      )}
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
  a &&
  b &&
  !isEvent(a) &&
  !isEvent(b) &&
  a.sender === b.sender &&
  a.direction === b.direction &&
  dayKey(a.createdAt) === dayKey(b.createdAt) &&
  Math.abs(new Date(b.createdAt) - new Date(a.createdAt)) < GROUP_GAP;

/** The message column inside the full-width scroller: centred, with the page's side padding. */
const COLUMN = 'mx-auto w-full max-w-3xl px-4 sm:px-6';

/** The newest message is one you (a person) sent — always scroll to show it. */
const sentByMe = (m) => m?.direction === 'outbound' && m?.sender !== 'ai' && m?.sender !== 'system';

/**
 * The message thread (react-virtuoso GroupedVirtuoso): only messages near the screen are drawn,
 * grouped by day with the day label sticking to the top. Opens at the newest message, follows new
 * ones while you're at the bottom (or when you sent them), and otherwise keeps your place and
 * offers a "N new messages" pill.
 */
export function Messages({
  messages,
  orders,
  agentName,
  channel,
  typing,
  unreadAtOpen,
  onOpenOrder,
  onMarkPaid,
  onApproveDraft,
  onDiscardDraft,
}) {
  const list = useRef(null);
  const atBottom = useRef(true);
  const seen = useRef(messages.length);
  const [unseen, setUnseen] = useState(0);

  // Payments become events in the timeline ("₦18,500 paid ✓"), placed at the time they were paid.
  const events = (orders || [])
    .filter((o) => o.paidAt)
    .map((o) => ({
      _id: `paid-${o._id}`,
      kind: 'paid',
      createdAt: o.paidAt,
      text: `${money(o.total, o.currency)} paid`,
    }));
  const timeline = [...messages, ...events].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  // One group per day: its first message's date (for the label) and how many items it holds.
  const days = [];
  for (const m of timeline) {
    const key = dayKey(m.createdAt);
    if (days.at(-1)?.key === key) days.at(-1).count++;
    else days.push({ key, date: m.createdAt, count: 1 });
  }

  // Everything present on first render is history: no entrance animation for it.
  const initialIds = useRef(null);
  if (initialIds.current === null) initialIds.current = new Set(timeline.map((m) => m._id));

  const toBottom = (behavior = 'smooth') => {
    list.current?.scrollTo({ top: Number.MAX_SAFE_INTEGER, behavior });
    setUnseen(0);
  };

  // Count messages that arrive while you're scrolled up (Virtuoso does the following itself).
  useEffect(() => {
    const added = messages.length - seen.current;
    seen.current = messages.length;
    if (added > 0 && !atBottom.current && !sentByMe(messages.at(-1))) setUnseen((n) => n + added);
  }, [messages]);

  // The typing bubble sits below the last message: bring it into view if you're at the bottom.
  useEffect(() => {
    if (typing && atBottom.current) toBottom();
  }, [typing]);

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
      <div className="grid flex-1 place-items-center bg-bg">
        <EmptyState
          size="sm"
          icon={Info}
          title="No messages yet"
          hint="Messages from this customer will appear here."
        />
      </div>
    );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <GroupedVirtuoso
        ref={list}
        className="min-h-0 flex-1 bg-bg"
        role="log"
        aria-live="polite"
        aria-label="Messages"
        groupCounts={days.map((d) => d.count)}
        computeItemKey={(i) => timeline[i]?._id ?? i}
        initialTopMostItemIndex={{ index: 'LAST', align: 'end' }}
        alignToBottom // a short chat sits at the bottom, next to the composer
        followOutput={(isAtBottom) => (isAtBottom || sentByMe(timeline.at(-1)) ? 'smooth' : false)}
        atBottomThreshold={80}
        atBottomStateChange={(b) => {
          atBottom.current = b;
          if (b) setUnseen(0);
        }}
        increaseViewportBy={{ top: 600, bottom: 300 }} // draw a little beyond the screen so fast scrolling stays filled
        groupContent={(g) => (
          <div className={COLUMN}>
            <DayLabel date={days[g].date} />
          </div>
        )}
        itemContent={(i) => {
          const m = timeline[i];
          const prev = timeline[i - 1];
          const next = timeline[i + 1];
          const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
          const isNew = !initialIds.current.has(m._id);
          return (
            // flow-root keeps each item's margins inside it, so Virtuoso measures heights correctly.
            <div className={cn(COLUMN, 'flow-root')}>
              {m._id === newFromId && <NewDivider />}
              {isEvent(m) ? (
                <EventChip m={m} animate={isNew} />
              ) : (
                <Bubble
                  m={m}
                  withPrev={!newDay && sameGroup(prev, m)}
                  withNext={sameGroup(m, next)}
                  orders={orders}
                  agentName={agentName}
                  ticks={receipts}
                  receipt={m._id === lastOutId}
                  animate={isNew}
                  onOpenOrder={onOpenOrder}
                  onMarkPaid={onMarkPaid}
                  onApproveDraft={() => onApproveDraft?.(m)}
                  onDiscardDraft={() => onDiscardDraft?.(m)}
                />
              )}
            </div>
          );
        }}
        context={{ typing, agentName }}
        components={{ Header: MessagesTop, Footer: MessagesBottom }}
      />
      {unseen > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
          <button
            type="button"
            onClick={() => toBottom()}
            className="btn-secondary btn-sm pointer-events-auto animate-pop-in rounded-full shadow-md"
          >
            {unseen === 1 ? '1 new message' : `${unseen} new messages`}
            <ArrowDown size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

/** A little breathing room above the first day label. */
function MessagesTop() {
  return <div className="h-2" aria-hidden="true" />;
}

/** Below the last message: the typing bubble while the agent writes, and bottom padding. */
function MessagesBottom({ context }) {
  return (
    <div className={cn(COLUMN, 'flow-root pb-6')}>
      {context?.typing && <TypingBubble agentName={context.agentName} />}
    </div>
  );
}

/** Day label; Virtuoso keeps the current day's label stuck to the top while you scroll through it. */
function DayLabel({ date }) {
  return (
    <div className="flex justify-center py-3">
      <span className="rounded-full bg-bg/90 px-3 py-0.5 text-caption font-medium text-tertiary backdrop-blur">
        {dayLabel(date)}
      </span>
    </div>
  );
}

function NewDivider() {
  return (
    <div
      className="my-4 flex items-center gap-3 text-caption font-semibold text-primary"
      role="separator"
      aria-label="New messages start here"
    >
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

/**
 * The moments that matter as centred chips, so the log reads like a story:
 * payment links in buoy orange, payments in green, everything else neutral.
 */
function EventChip({ m, animate }) {
  const Icon = eventIcon(m);
  const paid = m.kind === 'paid';
  const payment = !paid && Icon === CreditCard;
  return (
    <div className={cn('my-4 flex justify-center', animate && 'animate-message-in')}>
      <span
        className={cn(
          'inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-caption font-medium',
          paid
            ? 'border-success-border bg-success-subtle text-success-text'
            : payment
              ? 'border-warning-border bg-warning-subtle text-warning-text'
              : 'border-border bg-surface text-secondary'
        )}
      >
        {payment ? (
          <Link2 size={13} className="shrink-0" aria-hidden="true" />
        ) : (
          <Icon size={13} className="shrink-0" aria-hidden="true" />
        )}
        <span className="truncate">{m.text}</span>
      </span>
    </div>
  );
}

function TypingBubble({ agentName }) {
  return (
    <div className="mt-4 flex animate-message-in justify-end" role="status" aria-label={`${agentName} is typing`}>
      <div className={cn('flex h-9 items-center gap-1 rounded-2xl rounded-br-xs px-4', BUBBLE.ai)}>
        <span className="typing-dot size-1.5 rounded-full bg-on-accent/80" />
        <span className="typing-dot size-1.5 rounded-full bg-on-accent/80" />
        <span className="typing-dot size-1.5 rounded-full bg-on-accent/80" />
      </div>
    </div>
  );
}

const STATUS_WORD = { queued: 'Queued', sent: 'Sent', delivered: 'Delivered', read: 'Read' };

// Maritime: the customer on white cards (left); your side — AI and team — in solid navy (right).
// A line under each group says who sent it, when, and (WhatsApp) whether it was read.
const BUBBLE = {
  customer: 'border border-border bg-surface text-primary shadow-xs',
  ai: 'bg-accent text-on-accent shadow-xs',
  team: 'bg-accent text-on-accent shadow-xs',
};

function Bubble({
  m,
  withPrev,
  withNext,
  orders,
  agentName,
  ticks,
  receipt,
  animate,
  onOpenOrder,
  onMarkPaid,
  onApproveDraft,
  onDiscardDraft,
}) {
  const mine = m.direction === 'outbound';
  const ai = mine && m.sender === 'ai';
  const sending = m.status === 'sending';
  const failed = m.status === 'failed';
  const who = !mine ? 'customer' : ai ? 'ai' : 'team';

  // Approval mode: the AI's reply waits here until a team member sends or discards it.
  if (m.status === 'draft') {
    return (
      <div className={cn(withPrev ? 'mt-1' : 'mt-4', 'flex justify-end', animate && 'animate-message-in')}>
        <div className="w-full max-w-[78%] sm:max-w-[65%]">
          <div className="rounded-2xl rounded-br-xs border border-dashed border-accent bg-surface p-3.5 text-primary shadow-xs">
            <div className="mb-1.5 flex items-center gap-1.5 text-caption font-semibold text-accent-text">
              <Sparkles size={12} aria-hidden="true" /> Draft reply · not sent
            </div>
            <p className="break-words whitespace-pre-wrap text-body">{linkify(m.text || '', false)}</p>
          </div>
          <div className="mt-2 flex items-center justify-end gap-2">
            <Button size="sm" variant="tertiary" onClick={onDiscardDraft}>
              Discard
            </Button>
            <Button size="sm" variant="primary" onClick={onApproveDraft}>
              Send reply
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Pull out payment links that match a known order; they render as cards.
  const urls = (m.text || '').match(URL_RE) || [];
  const linkedByUrl = urls.map((u) => orders?.find((o) => o.paymentUrl && o.paymentUrl === u)).filter(Boolean);
  const linkedByMeta = (m.meta?.orderIds || [])
    .map((id) => orders?.find((o) => String(o._id) === String(id)))
    .filter(Boolean);
  const cards = [...new Map([...linkedByUrl, ...linkedByMeta].map((o) => [String(o._id), o])).values()];
  let text = m.text || '';
  for (const o of cards) text = text.replace(o.paymentUrl, '');
  if (cards.length)
    text = text
      .replace(/:?\s+[—–-]\s+/g, ' — ')
      .replace(/[\s:—–-]+$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

  // Entrance: your own message travels up from the composer (once, while sending); anything else rises in.
  // Your team's later copies (the server's confirmed version, or a failed state) never re-animate.
  const entrance = sending ? 'animate-message-send' : animate && who !== 'team' ? 'animate-message-in' : '';

  // Bubble corners follow the group: tight where bubbles touch, a small "tail" on the last one.
  const shape = mine
    ? cn('rounded-2xl', withPrev && 'rounded-tr-md', withNext ? 'rounded-br-md' : 'rounded-br-xs')
    : cn('rounded-2xl', withPrev && 'rounded-tl-md', withNext ? 'rounded-bl-md' : 'rounded-bl-xs');

  const side = mine ? 'justify-end' : 'justify-start';

  // Images (product photos out, customer photos in), voice notes and videos.
  const mediaSrc = m.mediaUrl || (m.type === 'image' ? m.meta?.imageUrl : null);
  const isImage =
    Boolean(mediaSrc) && (m.type === 'image' || m.type === 'attachment' || /^data:image\//.test(mediaSrc));
  const isAudio = Boolean(m.mediaUrl) && m.type === 'audio';
  const isVideo = Boolean(m.mediaUrl) && m.type === 'video';
  let displayText = text;
  if (isImage)
    displayText = displayText
      .replace(/^\[image(?::\s*|\])/, '')
      .replace(/\]$/, '')
      .trim();
  const hasBody = Boolean(displayText || isImage || isAudio || isVideo);

  // Under the last bubble of a group: "10:41" for the customer; "Ada · 10:42 · Read" for your side.
  const statusWord = ticks && mine && (receipt || m.status === 'read') ? STATUS_WORD[m.status] : null;
  const meta = !mine
    ? [time(m.createdAt)]
    : [who === 'ai' ? agentName : 'You', time(m.createdAt), statusWord].filter(Boolean);

  return (
    <div className={cn(withPrev ? 'mt-1' : 'mt-4', entrance)}>
      {hasBody && (
        <div className={cn('flex', side)}>
          <div
            className={cn(
              'max-w-[78%] px-4 py-2.5 text-body transition-opacity duration-(--dur-fast) sm:max-w-[65%]',
              BUBBLE[who],
              shape,
              sending && 'opacity-60'
            )}
          >
            {isImage && (
              <img
                src={mediaSrc}
                alt={displayText || 'Image'}
                className="mb-2 max-h-72 w-full rounded-lg object-cover"
                loading="lazy"
              />
            )}
            {isAudio && <audio controls src={m.mediaUrl} className="mb-2 w-full" />}
            {isVideo && <video controls src={m.mediaUrl} className="mb-2 w-full rounded-lg" />}
            {displayText && <p className="break-words whitespace-pre-wrap">{linkify(displayText, mine)}</p>}
          </div>
        </div>
      )}
      {/* Payment links render as their own card under the message, never boxed inside the bubble. */}
      {cards.map((o) => (
        <div key={o._id} className={cn('flex', side, text && 'mt-2')}>
          <PaymentCard order={o} onOpen={() => onOpenOrder(o)} onMarkPaid={() => onMarkPaid(o)} />
        </div>
      ))}
      {!withNext && !sending && !failed && (
        <div
          className={cn(
            'mt-1 flex items-center gap-1 text-caption text-tertiary tabular-nums',
            mine ? 'justify-end' : 'justify-start'
          )}
        >
          {who === 'ai' && <Sparkles size={11} aria-hidden="true" />}
          {meta.join(' · ')}
        </div>
      )}
      {(failed || sending) && (
        <div className={cn('mt-1 text-right text-caption', failed ? 'font-medium text-danger-text' : 'text-tertiary')}>
          {failed ? 'Not delivered' : 'Sending…'}
        </div>
      )}
    </div>
  );
}

function PaymentCard({ order, onOpen, onMarkPaid }) {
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
      className={cn(
        'w-72 max-w-full overflow-hidden border bg-surface text-primary shadow-sm transition-colors duration-(--dur-slow)',
        paid ? 'border-success-border' : 'border-border',
        flash && 'animate-paid-flash'
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="focus-ring block w-full px-4 pt-4 pb-3 text-left transition-colors duration-(--dur-fast) hover:bg-surface-hover"
        aria-label={`View order ${order.paymentReference}, ${money(order.total, order.currency)}`}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-caption text-tertiary">
            {paid ? (
              <CircleCheck size={13} className="text-success" aria-hidden="true" />
            ) : (
              <Link2 size={13} aria-hidden="true" />
            )}
            {paid ? 'Paid' : order.paymentMethod === 'bank_transfer' ? 'Bank transfer' : 'Payment link'}
          </span>
          <OrderStatus status={order.status} />
        </div>
        <div className="mt-1 text-title font-semibold tabular-nums">{money(order.total, order.currency)}</div>
        <div className="mt-1 truncate text-meta text-secondary" title={items}>
          {items}
        </div>
        {order.deliveryFee > 0 && (
          <div className="mt-0.5 text-caption text-tertiary">
            Includes {money(order.deliveryFee, order.currency)} delivery
          </div>
        )}
      </button>
      {order.paymentMethod === 'bank_transfer' ? (
        <div className="border-t border-border bg-surface-sunken px-4 py-3 text-meta">
          <p className="font-medium text-primary">{order.bankTransfer?.bankName}</p>
          <p className="text-secondary">{order.bankTransfer?.accountName}</p>
          <p className="font-semibold tabular-nums text-primary">{order.bankTransfer?.accountNumber}</p>
          {order.status === 'pending_payment' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMarkPaid();
              }}
              className="btn-secondary btn-sm mt-2 w-full"
            >
              Mark as paid
            </button>
          )}
        </div>
      ) : order.paymentUrl ? (
        <a
          href={order.paymentUrl}
          target="_blank"
          rel="noreferrer"
          className="focus-ring flex h-10 items-center justify-between border-t border-border bg-surface-sunken px-4 text-meta font-medium text-secondary transition-colors duration-(--dur-fast) hover:bg-surface-hover hover:text-primary"
        >
          Open checkout <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      ) : null}
    </div>
  );
}

/** Turns URLs into links. On the solid accent bubble links keep the bubble's text colour. */
function linkify(text = '', onAccent) {
  return text.split(URL_RE).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a
        key={i}
        href={part}
        target="_blank"
        rel="noreferrer"
        className={cn('underline underline-offset-2', onAccent ? 'text-on-accent' : 'text-accent-text')}
      >
        {part}
      </a>
    ) : (
      part
    )
  );
}
