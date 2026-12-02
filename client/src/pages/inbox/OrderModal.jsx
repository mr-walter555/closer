import { ArrowUpRight, Copy, Sparkle, User } from '@phosphor-icons/react';
import { money } from '../../lib/hooks';
import { Button, Modal } from '../../components/ui';
import { toast } from '../../components/Toast';
import { OrderStatus } from './CustomerPanel';

const when = (d) => (d ? new Date(d).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1 text-meta">
      <dt className="text-secondary">{label}</dt>
      <dd className="text-right font-medium text-primary">{children}</dd>
    </div>
  );
}

export default function OrderModal({ order, agentName, onClose }) {
  const currency = order.currency || 'NGN';
  const subtotal = order.subtotal ?? order.items.reduce((s, i) => s + (i.unitPrice || 0) * i.quantity, 0);
  const discount = order.discount || 0;
  const byAi = order.createdBy === 'ai';
  const open = order.status === 'pending_payment';

  const copy = () =>
    navigator.clipboard.writeText(order.paymentUrl).then(
      () => toast.success('Payment link copied'),
      () => toast.error("Couldn't copy the link. Your browser blocked clipboard access.")
    );

  return (
    <Modal
      title="Order"
      onClose={onClose}
      footer={
        order.paymentUrl && (
          <>
            <Button variant="tertiary" icon={Copy} onClick={copy}>
              Copy link
            </Button>
            <a href={order.paymentUrl} target="_blank" rel="noreferrer" className={open ? 'btn-primary' : 'btn-secondary'}>
              Open checkout <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </>
        )
      }
    >
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <div className="text-heading font-semibold tabular-nums">{money(order.total, currency)}</div>
          <div className="mt-1 font-mono text-caption text-secondary">{order.paymentReference}</div>
        </div>
        <OrderStatus status={order.status} />
      </div>

      <ul className="divide-y divide-border-subtle rounded-control border border-border">
        {order.items.map((i, idx) => (
          <li key={idx} className="flex items-center gap-3 px-3 py-3 text-meta">
            <span className="grid h-6 min-w-6 place-items-center rounded-chip bg-surface-active px-1 text-caption font-medium tabular-nums text-secondary">{i.quantity}×</span>
            <span className="min-w-0 flex-1 truncate text-primary">{i.name}</span>
            {i.unitPrice != null && (
              <span className="text-right tabular-nums text-primary">
                {money(i.unitPrice * i.quantity, currency)}
                {i.quantity > 1 && <span className="block text-caption text-tertiary">{money(i.unitPrice, currency)} each</span>}
              </span>
            )}
          </li>
        ))}
      </ul>

      <dl className="mt-3 border-b border-border-subtle pb-2">
        {discount > 0 && (
          <>
            <Row label="Subtotal">{money(subtotal, currency)}</Row>
            <Row label="Discount">−{money(discount, currency)}</Row>
          </>
        )}
        <Row label="Total">{money(order.total, currency)}</Row>
      </dl>

      <dl className="mt-2">
        <Row label="Created by">
          <span className="inline-flex items-center gap-1">
            {byAi ? <Sparkle size={14} weight="fill" className="text-accent" aria-hidden="true" /> : <User size={14} className="text-icon" aria-hidden="true" />}
            {byAi ? agentName : 'Your team'}
          </span>
        </Row>
        <Row label="Created">{when(order.createdAt)}</Row>
        {order.paidAt && <Row label="Paid">{when(order.paidAt)}</Row>}
      </dl>
    </Modal>
  );
}
