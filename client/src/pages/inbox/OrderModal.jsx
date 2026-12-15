import { useState } from 'react';
import { ArrowUpRight, ChevronRight, CircleCheck, Copy, Sparkles, User } from '@/lib/icons';
import { useApi } from '../../lib/api';
import { money } from '../../lib/hooks';
import { Button, Modal } from '../../components/ui';
import { toast } from '../../components/Toast';
import { OrderStatus } from './CustomerPanel';

const when = (d) =>
  d
    ? new Date(d).toLocaleString('en-NG', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1 text-meta">
      <dt className="text-secondary">{label}</dt>
      <dd className="text-right font-medium text-primary">{children}</dd>
    </div>
  );
}

export default function OrderModal({ order, agentName, onClose, onChanged, onOpenChat }) {
  const api = useApi();
  const [busy, setBusy] = useState(null);
  const currency = order.currency || 'NGN';
  const subtotal = order.subtotal ?? order.items.reduce((s, i) => s + (i.unitPrice || 0) * i.quantity, 0);
  const discount = order.discount || 0;
  const deliveryFee = order.deliveryFee || 0;
  const byAi = order.createdBy === 'ai';
  const open = order.status === 'pending_payment';

  const transfer = order.paymentMethod === 'bank_transfer';
  const copy = () => {
    const value = transfer ? order.bankTransfer?.accountNumber : order.paymentUrl;
    navigator.clipboard.writeText(value || '').then(
      () => toast.success(transfer ? 'Account number copied' : 'Payment link copied'),
      () => toast.error("Couldn't copy. Your browser blocked clipboard access.")
    );
  };

  const updateStatus = async (status) => {
    setBusy(status);
    try {
      await api(`/orders/${order._id}`, { method: 'PATCH', body: { status } });
      toast.success(status === 'fulfilled' ? 'Order marked as delivered' : 'Order cancelled');
      onChanged?.();
      onClose();
    } catch (e) {
      toast.error(`Couldn't update the order. ${e.message}`);
    } finally {
      setBusy(null);
    }
  };

  const markPaid = async () => {
    setBusy('paid');
    try {
      await api(`/orders/${order._id}/mark-paid`, { method: 'POST' });
      toast.success('Payment confirmed');
      onChanged?.();
      onClose();
    } catch (e) {
      toast.error(`Couldn't confirm payment. ${e.message}`);
    } finally {
      setBusy(null);
    }
  };

  const remind = async () => {
    setBusy('remind');
    try {
      await api(`/orders/${order._id}/follow-up`, { method: 'POST' });
      toast.success('Reminder sent');
      onChanged?.();
      onClose();
    } catch (e) {
      toast.error(`Couldn't send the reminder. ${e.message}`);
    } finally {
      setBusy(null);
    }
  };

  const canCopy = Boolean(order.paymentUrl || transfer);
  const canAct = open || order.status === 'paid';
  const hasFooter = canCopy || canAct || Boolean(onOpenChat);

  return (
    <Modal
      title="Order"
      onClose={onClose}
      footer={
        hasFooter && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenChat && (
                <Button variant="tertiary" icon={ChevronRight} onClick={onOpenChat}>
                  Open chat
                </Button>
              )}
              {canCopy && (
                <Button variant="tertiary" icon={Copy} onClick={copy}>
                  {transfer ? 'Copy account number' : 'Copy link'}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {open && (
                <Button variant="secondary" loading={busy === 'remind'} disabled={Boolean(busy)} onClick={remind}>
                  Send reminder
                </Button>
              )}
              {open && (
                <Button
                  variant="tertiary"
                  loading={busy === 'cancelled'}
                  disabled={Boolean(busy)}
                  onClick={() => updateStatus('cancelled')}
                >
                  Cancel order
                </Button>
              )}
              {transfer && open && (
                <Button loading={busy === 'paid'} disabled={Boolean(busy)} onClick={markPaid}>
                  Mark as paid
                </Button>
              )}
              {!transfer && open && order.paymentUrl && (
                <a href={order.paymentUrl} target="_blank" rel="noreferrer" className="btn-primary">
                  Open checkout <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              )}
              {order.status === 'paid' && (
                <Button
                  variant="primary"
                  icon={CircleCheck}
                  loading={busy === 'fulfilled'}
                  disabled={Boolean(busy)}
                  onClick={() => updateStatus('fulfilled')}
                >
                  Mark delivered
                </Button>
              )}
            </div>
          </>
        )
      }
    >
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <div className="text-heading font-semibold tabular-nums">{money(order.total, currency)}</div>
          <div className="mt-1 text-caption text-secondary">{order.paymentReference}</div>
        </div>
        <OrderStatus status={order.status} />
      </div>

      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {order.items.map((i, idx) => (
          <li key={idx} className="flex items-center gap-3 px-3 py-3 text-meta">
            <span className="grid h-6 min-w-6 place-items-center rounded-md bg-surface-active px-1 text-caption font-medium tabular-nums text-secondary">
              {i.quantity}×
            </span>
            <span className="min-w-0 flex-1 truncate text-primary">{i.name}</span>
            {i.unitPrice != null && (
              <span className="text-right tabular-nums text-primary">
                {money(i.unitPrice * i.quantity, currency)}
                {i.quantity > 1 && (
                  <span className="block text-caption text-tertiary">{money(i.unitPrice, currency)} each</span>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>

      <dl className="mt-3 border-b border-border-subtle pb-2">
        {(discount > 0 || deliveryFee > 0) && <Row label="Subtotal">{money(subtotal, currency)}</Row>}
        {discount > 0 && <Row label="Discount">−{money(discount, currency)}</Row>}
        {deliveryFee > 0 && (
          <Row label={`Delivery${order.deliveryZoneName ? ` · ${order.deliveryZoneName}` : ''}`}>
            {money(deliveryFee, currency)}
          </Row>
        )}
        <Row label="Total">{money(order.total, currency)}</Row>
      </dl>

      {transfer && order.bankTransfer && (
        <dl className="mt-3 rounded-control border border-border bg-surface-sunken px-3 py-2">
          <Row label="Bank">{order.bankTransfer.bankName}</Row>
          <Row label="Account name">{order.bankTransfer.accountName}</Row>
          <Row label="Account number">{order.bankTransfer.accountNumber}</Row>
          <Row label="Payment reference">{order.paymentReference}</Row>
        </dl>
      )}

      <dl className="mt-2">
        <Row label="Created by">
          <span className="inline-flex items-center gap-1">
            {byAi ? (
              <Sparkles size={14} className="text-icon" aria-hidden="true" />
            ) : (
              <User size={14} className="text-icon" aria-hidden="true" />
            )}
            {byAi ? agentName : 'Your team'}
          </span>
        </Row>
        <Row label="Created">{when(order.createdAt)}</Row>
        {order.lastFollowUpAt && <Row label="Last reminder">{when(order.lastFollowUpAt)}</Row>}
        {order.paidAt && <Row label="Paid">{when(order.paidAt)}</Row>}
        {order.fulfilledAt && <Row label="Delivered">{when(order.fulfilledAt)}</Row>}
      </dl>
    </Modal>
  );
}
