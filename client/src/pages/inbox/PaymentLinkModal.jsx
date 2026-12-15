import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Package, Plus } from '@/lib/icons';
import { useApi } from '../../lib/api';
import { money, useFetch } from '../../lib/hooks';
import { Button, EmptyState, Modal, Skeleton } from '../../components/ui';
import { Label } from '@/components/shadcn/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/shadcn/select';
import { toast } from '../../components/Toast';

export default function PaymentLinkModal({ conversationId, onClose, onDone }) {
  const api = useApi();
  const { data: products } = useFetch('/products');
  const { data: zonesData } = useFetch('/delivery-zones');
  const business = useFetch('/business').data;
  const [qty, setQty] = useState({});
  const [zoneId, setZoneId] = useState('');
  const [busy, setBusy] = useState(false);
  const zoneFieldId = useId();

  const active = useMemo(() => (products || []).filter((p) => p.active), [products]);
  const zones = useMemo(() => (zonesData || []).filter((z) => z.active !== false), [zonesData]);
  const zone = zones.find((z) => z._id === zoneId);
  const items = Object.entries(qty)
    .filter(([, q]) => q > 0)
    .map(([productId, quantity]) => ({ productId, quantity }));
  const goodsTotal = items.reduce(
    (s, i) => s + (active.find((p) => p._id === i.productId)?.price || 0) * i.quantity,
    0
  );
  const deliveryFee = zone?.fee || 0;
  const total = goodsTotal + deliveryFee;
  const bank = business?.bankTransfer;
  const bankTransferReady = Boolean(bank?.bankName && bank?.accountName && bank?.accountNumber);

  const change = (p, delta) => {
    setQty((q) => {
      const max = p.stock === null || p.stock === undefined ? Infinity : p.stock;
      const next = Math.max(0, Math.min(max, (q[p._id] || 0) + delta));
      return { ...q, [p._id]: next };
    });
  };

  const submit = async () => {
    setBusy(true);
    try {
      const result = await api(`/conversations/${conversationId}/payment-link`, {
        method: 'POST',
        body: { items, ...(zoneId ? { deliveryZoneId: zoneId } : {}) },
      });
      onDone(result.order?.paymentMethod);
    } catch (e) {
      toast.error(`Couldn't create the payment request. ${e.message}`);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={bankTransferReady ? 'Send bank details' : 'Send a payment link'}
      onClose={onClose}
      footer={
        active.length > 0 && (
          <>
            <div aria-live="polite">
              <div className="text-caption text-secondary">Total</div>
              <div className="text-body-lg font-semibold tabular-nums">{money(total)}</div>
              {deliveryFee > 0 && <div className="text-caption text-tertiary">incl. {money(deliveryFee)} delivery</div>}
            </div>
            <div className="flex gap-2">
              <Button variant="tertiary" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} disabled={!items.length} onClick={submit}>
                {bankTransferReady ? 'Send bank details' : 'Send link'}
              </Button>
            </div>
          </>
        )
      }
    >
      {!products && (
        <div className="space-y-3" role="status" aria-label="Loading products">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      )}

      {products && !active.length && (
        <EmptyState
          size="sm"
          icon={Package}
          title="No products to sell"
          hint="Add a product first, then you can request payment for it here."
          action={
            <Link to="/products" className="btn-primary btn-sm">
              Add products
            </Link>
          }
        />
      )}

      {active.length > 0 && (
        <div className="mb-4">
          <Label htmlFor={zoneFieldId} className="mb-2">
            Delivery
          </Label>
          <Select value={zoneId || 'none'} onValueChange={(v) => setZoneId(v === 'none' ? '' : v)}>
            <SelectTrigger id={zoneFieldId} className="w-full border-border-strong bg-surface">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="border-border">
              <SelectItem value="none" className="focus:bg-surface-active">
                No delivery charge
              </SelectItem>
              {zones.map((z) => (
                <SelectItem key={z._id} value={z._id} className="focus:bg-surface-active">
                  {z.name} · {z.fee ? money(z.fee) : 'free'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-1.5 text-caption text-tertiary">Pick a zone to add its delivery fee to the total.</p>
        </div>
      )}

      {active.length > 0 && (
        <ul className="-my-2 max-h-80 divide-y divide-border-subtle overflow-y-auto">
          {active.map((p) => {
            const n = qty[p._id] || 0;
            const out = p.stock === 0;
            return (
              <li key={p._id} className={`flex items-center gap-3 py-3 ${out ? 'opacity-50' : ''}`}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-body font-medium text-primary">{p.name}</div>
                  <div className="text-caption tabular-nums text-secondary">
                    {money(p.price)}
                    {p.stock !== null && p.stock !== undefined && ` · ${out ? 'Out of stock' : `${p.stock} in stock`}`}
                  </div>
                </div>
                <div
                  className="flex items-center rounded-md border border-border-strong shadow-xs"
                  role="group"
                  aria-label={`Quantity of ${p.name}`}
                >
                  <button
                    type="button"
                    disabled={!n}
                    onClick={() => change(p, -1)}
                    className="icon-btn rounded-r-none"
                    aria-label={`Remove one ${p.name}`}
                  >
                    <Minus size={14} />
                  </button>
                  <span
                    className="w-8 border-x border-border text-center text-body leading-8 font-medium tabular-nums"
                    aria-live="polite"
                  >
                    {n}
                  </span>
                  <button
                    type="button"
                    disabled={out}
                    onClick={() => change(p, 1)}
                    className="icon-btn rounded-l-none"
                    aria-label={`Add one ${p.name}`}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
