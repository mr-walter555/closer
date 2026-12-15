import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CircleAlert, CircleUser, RotateCw, Sparkles } from '@/lib/icons';
import { useApi } from '../../lib/api';
import { useFetch } from '../../lib/hooks';
import { formatPhone } from '../../lib/format';
import { Avatar, Button, Drawer, EmptyState, Skeleton } from '../../components/ui';
import { cn } from '@/lib/utils';
import { toast } from '../../components/Toast';
import CustomerPanel, { CustomerDetails, currentOrder, currentProduct } from './CustomerPanel';
import PaymentLinkModal from './PaymentLinkModal';
import OrderModal from './OrderModal';
import Composer from './ThreadComposer';
import { DealStrip, Messages } from './ThreadMessages';
import { CHANNEL_NAMES, aiTypingFromThread, isTypingTarget } from './helpers';

// Header status pill: [pill classes, dot classes]. "replying" = the AI is writing right now.
const STATUS_STYLE = {
  replying: ['border-border bg-surface text-primary', 'bg-success animate-pulse'],
  ai: ['border-border bg-surface text-primary', 'bg-success'],
  human: ['border-warning-border bg-warning-subtle text-warning-text', 'bg-warning'],
  closed: ['border-border bg-surface text-tertiary', 'bg-icon-muted'],
};
const statusLabel = (key, agentName) =>
  ({
    replying: `${agentName} is replying`,
    ai: `${agentName} is handling this`,
    human: 'You are handling this',
    closed: 'Closed',
  })[key];

/** City from the customer's saved facts, e.g. "Lekki, Lagos". */
const cityOf = (customer) => customer?.facts?.find((f) => /city|location|area/i.test(f.key))?.value;

export default function Thread({ id, initialUnread = 0, onChange, backTo, agentName, agentOn, shortcutsPaused }) {
  const api = useApi();
  const { data, reload, error } = useFetch(`/conversations/${id}`, { interval: 3000 });
  const products = useFetch('/products', { interval: 60000 }).data;
  const business = useFetch('/business').data;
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
    api(`/conversations/${id}/read`, { method: 'POST' })
      .then(onChange)
      .catch(() => {});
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
  const setMode = (mode, extra, failMsg) =>
    act(() => api(`/conversations/${id}/mode`, { method: 'POST', body: { mode, ...extra } }), failMsg);

  // Optimistic send: show the bubble right away, confirm (or mark failed) when the server answers.
  const send = async (text) => {
    const tmp = {
      _id: `tmp-${Date.now()}`,
      direction: 'outbound',
      sender: 'human',
      text,
      createdAt: new Date().toISOString(),
      status: 'sending',
    };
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

  // Approval mode: send or throw away a draft the AI wrote.
  const approveDraft = async (m) => {
    setBusy(true);
    try {
      await api(`/messages/${m._id}/approve`, { method: 'POST' });
      toast.success('Draft reply sent');
      await reload();
      onChange();
    } catch (e) {
      toast.error(`Couldn't send the draft. ${e.message}`);
    } finally {
      setBusy(false);
    }
  };
  const discardDraft = async (m) => {
    setBusy(true);
    try {
      await api(`/messages/${m._id}/discard`, { method: 'POST' });
      await reload();
      onChange();
    } catch (e) {
      toast.error(`Couldn't discard the draft. ${e.message}`);
    } finally {
      setBusy(false);
    }
  };
  keys.current = {
    ready: true,
    paused: shortcutsPaused || showPay || busy,
    mode: c.mode,
    toggle: c.mode === 'ai' ? takeOver : handBack,
    close,
  };

  const all = [...messages, ...pending];
  const typing = aiTypingFromThread(c.mode, all, agentOn);
  const statusKey = typing ? 'replying' : STATUS_STYLE[c.mode] ? c.mode : 'closed';
  const [statusPill, statusDot] = STATUS_STYLE[statusKey];

  const subline = [CHANNEL_NAMES[c.channel] || c.channel, formatPhone(c.customer?.phone), cityOf(c.customer)]
    .filter(Boolean)
    .join(' · ');
  const order = currentOrder(orders);
  const product = currentProduct(products, order, messages);

  return (
    <div className="flex min-w-0 flex-1 animate-fade-in">
      <section className="flex min-w-0 flex-1 flex-col bg-bg" aria-label={`Conversation with ${name}`}>
        {/* ── Header: who, where, live status, Take over ── */}
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border bg-surface px-4">
          <Link to={backTo} className="icon-btn -ml-2 md:hidden" aria-label="Back to inbox">
            <ArrowLeft size={18} />
          </Link>
          <Avatar name={name} seed={c.customer?._id} size="sm" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-body font-bold text-primary" title={name}>
              {name}
            </h1>
            {subline && <p className="truncate text-caption text-tertiary">{subline}</p>}
          </div>
          {/* Live status. Keyed so a change re-mounts it and cross-fades. */}
          <span
            key={statusKey}
            role="status"
            className={cn(
              'hidden h-7 shrink-0 animate-fade-in items-center gap-1.5 rounded-full border px-3 text-caption font-medium sm:inline-flex',
              statusPill
            )}
          >
            <span className={cn('size-2 rounded-full', statusDot)} aria-hidden="true" />
            {statusLabel(statusKey, agentName)}
          </span>
          <button
            type="button"
            onClick={() => setShowCustomer(true)}
            className="icon-btn lg:hidden"
            aria-label="Product, order and customer"
          >
            <CircleUser size={18} />
          </button>
          {c.mode !== 'closed' && (
            <Button
              variant={c.mode === 'ai' ? 'primary' : 'secondary'}
              size="sm"
              loading={busy}
              onClick={c.mode === 'ai' ? takeOver : handBack}
              title={c.mode === 'ai' ? 'Take over (T)' : `Hand back to ${agentName} (T)`}
              className="shrink-0 rounded-full px-4"
            >
              {c.mode === 'ai' ? (
                'Take over'
              ) : (
                <>
                  <Sparkles size={14} aria-hidden="true" /> Let {agentName} reply
                </>
              )}
            </Button>
          )}
        </header>

        <DealStrip product={product} order={order} messages={messages} />

        <Messages
          messages={all}
          orders={orders}
          agentName={agentName}
          channel={c.channel}
          typing={typing}
          unreadAtOpen={unreadAtOpen}
          onOpenOrder={(o) => setOpenOrderId(o._id)}
          onMarkPaid={(o) =>
            act(() => api(`/orders/${o._id}/mark-paid`, { method: 'POST' }), "Couldn't confirm payment")
          }
          onApproveDraft={approveDraft}
          onDiscardDraft={discardDraft}
        />

        <Composer
          data={data}
          mode={c.mode}
          channel={c.channel}
          lastInboundAt={c.lastInboundAt}
          agentName={agentName}
          paymentLabel={
            business?.bankTransfer?.bankName &&
            business?.bankTransfer?.accountName &&
            business?.bankTransfer?.accountNumber
              ? 'Send bank details'
              : 'Request payment'
          }
          onSend={send}
          onPaymentLink={() => setShowPay(true)}
          onReload={() => {
            reload();
            onChange();
          }}
          inputRef={replyRef}
        />
      </section>

      <CustomerPanel orders={orders} messages={messages} customer={c.customer} agentName={agentName} />

      {showCustomer && (
        <Drawer title="Product, order and customer" onClose={() => setShowCustomer(false)}>
          <CustomerDetails orders={orders} messages={messages} customer={c.customer} agentName={agentName} />
        </Drawer>
      )}

      {/* Look the order up by id so its status stays live while the modal is open. */}
      {openOrderId && orders.find((o) => o._id === openOrderId) && (
        <OrderModal
          order={orders.find((o) => o._id === openOrderId)}
          agentName={agentName}
          onClose={() => setOpenOrderId(null)}
          onChanged={() => {
            reload();
            onChange();
          }}
        />
      )}

      {showPay && (
        <PaymentLinkModal
          conversationId={id}
          onClose={() => setShowPay(false)}
          onDone={(paymentMethod) => {
            setShowPay(false);
            toast.success(paymentMethod === 'bank_transfer' ? 'Bank transfer details sent' : 'Payment link sent');
            reload();
            onChange();
          }}
        />
      )}
    </div>
  );
}

function ThreadSkeleton() {
  return (
    <div className="flex min-w-0 flex-1 flex-col" role="status" aria-label="Loading conversation">
      <div className="flex-1 space-y-3 bg-surface p-6">
        <Skeleton className="h-10 w-1/2 rounded-2xl" />
        <Skeleton className="ml-auto h-14 w-2/5 rounded-2xl" />
        <Skeleton className="h-10 w-1/3 rounded-2xl" />
        <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
      </div>
    </div>
  );
}
