import { useState } from 'react';
import { Package } from '@/lib/icons';
import { money, useFetch } from '../../lib/hooks';
import { cn } from '@/lib/utils';

// Status pills, shared with the payment card in the chat.
const STATUS = {
  paid: ['Paid', 'bg-success-subtle text-success-text'],
  fulfilled: ['Delivered', 'bg-surface-active text-secondary'],
  pending_payment: ['Awaiting payment', 'bg-warning-subtle text-warning-text'],
  failed: ['Payment failed', 'bg-danger-subtle text-danger-text'],
  cancelled: ['Cancelled', 'bg-surface-active text-secondary'],
};

export function OrderStatus({ status }) {
  const [label, tone] = STATUS[status] || [status, 'bg-surface-active text-secondary'];
  return (
    <span
      data-status-pill
      className={cn(
        'inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full px-2 text-caption font-semibold whitespace-nowrap',
        tone
      )}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {label}
    </span>
  );
}

// The stock bar is full at this many units; fewer shows as a shorter bar.
const STOCK_BAR_FULL = 16;
const LOW_STOCK = 5;

/** Docked panel on wide screens. On smaller screens Thread shows <CustomerDetails> in a Drawer instead. */
export default function CustomerPanel(props) {
  return (
    <aside
      aria-label="Product, order and customer"
      className="hidden w-76 shrink-0 overflow-y-auto border-l border-border bg-surface lg:block"
    >
      <CustomerDetails {...props} />
    </aside>
  );
}

/** The chat's current order: an unpaid one if there is one, otherwise the newest. */
export function currentOrder(orders = []) {
  const byNewest = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return byNewest.find((o) => o.status === 'pending_payment') || byNewest[0] || null;
}

/** The product this chat is about: the current order's first item, else the last product named in the chat. */
export function currentProduct(products, order, messages = []) {
  if (!products?.length) return null;
  const fromOrder = order?.items?.[0]?.name;
  if (fromOrder) {
    const p = products.find((x) => x.name.toLowerCase() === fromOrder.toLowerCase());
    if (p) return p;
  }
  for (let i = messages.length - 1; i >= 0; i--) {
    const text = (messages[i].text || '').toLowerCase();
    const p = text && products.find((x) => text.includes(x.name.toLowerCase()));
    if (p) return p;
  }
  return null;
}

/** Turns a saved fact into a short chip: dress_size 12 → "Size 12", favourite_colour Emerald → "Loves emerald". */
function factChip({ key, value }) {
  if (!value) return null;
  if (/size/i.test(key)) return `Size ${value}`;
  if (/favou?rite_?colou?r/i.test(key)) return `Loves ${String(value).toLowerCase()}`;
  return value;
}

/**
 * Product · Order · Customer, as in the Maritime Inbox artboard.
 *   Product  — photo, name, price · category, stock bar
 *   Order    — status, Item, Delivery, Total, reference · Copy link
 *   Customer — Spent, Orders, What <agent> knows
 */
export function CustomerDetails({ orders, messages, customer, agentName = 'AI' }) {
  const products = useFetch('/products', { interval: 60000 }).data;
  const order = currentOrder(orders);
  const product = currentProduct(products, order, messages);
  const [copied, setCopied] = useState(false);

  const first = order?.items?.[0];
  const more = (order?.items?.length || 0) - 1;
  const item = first ? `${first.quantity}× ${first.name}${more > 0 ? ` +${more}` : ''}` : null;
  const delivery = order?.delivery;
  const deliveryText = delivery
    ? [delivery.area || delivery.label, delivery.fee != null && money(delivery.fee, order.currency)]
        .filter(Boolean)
        .join(' · ')
    : null;

  const spent =
    customer?.totalSpent ??
    (orders || [])
      .filter((o) => o.status === 'paid' || o.status === 'fulfilled')
      .reduce((s, o) => s + (o.total || 0), 0);
  const orderCount = customer?.ordersCount ?? (orders || []).length;
  const chips = (customer?.facts || []).map(factChip).filter(Boolean);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(
        order.paymentMethod === 'bank_transfer' ? order.bankTransfer?.accountNumber || '' : order.paymentUrl || ''
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked — nothing to do */
    }
  };

  return (
    <div className="divide-y divide-border">
      {/* ── Product ── */}
      <section aria-labelledby="panel-product" className="p-5">
        <Heading id="panel-product">Product</Heading>
        {product ? (
          <>
            <div className="flex items-center gap-3">
              <ProductPhoto product={product} />
              <div className="min-w-0">
                <div className="truncate text-body font-semibold text-primary">{product.name}</div>
                <div className="truncate text-meta text-tertiary tabular-nums">
                  {money(product.price)}
                  {product.category && ` · ${product.category}`}
                </div>
              </div>
            </div>
            <Stock stock={product.stock} />
          </>
        ) : (
          <p className="text-meta text-tertiary">No product mentioned yet.</p>
        )}
      </section>

      {/* ── Order ── */}
      <section aria-labelledby="panel-order" className="p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Heading id="panel-order" className="mb-0">
            Order
          </Heading>
          {order && <OrderStatus status={order.status} />}
        </div>
        {order ? (
          <>
            <dl className="text-meta">
              <Line label="Item" value={item} />
              <Line label="Delivery" value={deliveryText} />
              {order.paymentMethod === 'bank_transfer' && <Line label="Bank" value={order.bankTransfer?.bankName} />}
              {order.paymentMethod === 'bank_transfer' && (
                <Line label="Account no." value={order.bankTransfer?.accountNumber} />
              )}
              <div className="mt-1 flex min-h-8 items-center justify-between gap-3 border-t border-border pt-2">
                <dt className="text-body font-semibold text-primary">Total</dt>
                <dd className="text-body font-semibold text-primary tabular-nums">
                  {money(order.total, order.currency)}
                </dd>
              </div>
            </dl>
            <p className="mt-2 text-caption text-tertiary">
              {order.paymentReference}
              {(order.paymentUrl || order.paymentMethod === 'bank_transfer') && (
                <>
                  {' · '}
                  <button
                    type="button"
                    onClick={copyLink}
                    className="focus-ring rounded-chip font-semibold text-accent-text hover:underline"
                  >
                    {copied ? 'Copied' : order.paymentMethod === 'bank_transfer' ? 'Copy account number' : 'Copy link'}
                  </button>
                </>
              )}
            </p>
          </>
        ) : (
          <p className="text-meta text-tertiary">No order yet. Request payment when they're ready.</p>
        )}
      </section>

      {/* ── Customer ── */}
      <section aria-labelledby="panel-customer" className="p-5">
        <Heading id="panel-customer">Customer</Heading>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-body-lg font-bold text-primary tabular-nums">{money(spent)}</p>
            <p className="text-caption text-tertiary">Spent</p>
          </div>
          <div>
            <p className="text-body-lg font-bold text-primary tabular-nums">{orderCount}</p>
            <p className="text-caption text-tertiary">Orders</p>
          </div>
        </div>
        <p className="mt-4 mb-2 text-caption font-medium text-secondary">What {agentName} knows</p>
        {chips.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <li key={c} className="rounded-full border border-border bg-bg px-2.5 py-1 text-caption text-primary">
                {c}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-caption text-tertiary">
            Nothing saved yet. {agentName} remembers sizes, cities and preferences as they come up.
          </p>
        )}
      </section>
    </div>
  );
}

function Heading({ id, children, className }) {
  return (
    <h3 id={id} className={cn('mb-3 text-caption font-semibold tracking-wide text-tertiary uppercase', className)}>
      {children}
    </h3>
  );
}

function Line({ label, value }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <dt className="text-secondary">{label}</dt>
      <dd className="min-w-0 truncate text-right text-primary">{value || '—'}</dd>
    </div>
  );
}

function ProductPhoto({ product }) {
  const src = product.image || product.imageUrl || product.images?.[0];
  return src ? (
    <img src={src} alt="" className="size-12 shrink-0 rounded-control border border-border object-cover" />
  ) : (
    <span
      className="grid size-12 shrink-0 place-items-center rounded-control border border-border bg-surface-active text-icon"
      aria-hidden="true"
    >
      <Package size={20} />
    </span>
  );
}

function Stock({ stock }) {
  const counted = typeof stock === 'number';
  const low = counted && stock > 0 && stock <= LOW_STOCK;
  const label = !counted ? 'Made to order' : stock > 0 ? 'In stock' : 'Out of stock';
  const pct = counted ? Math.min(stock, STOCK_BAR_FULL) / STOCK_BAR_FULL : 0;
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between text-meta">
        <span className="text-secondary">{label}</span>
        {counted && stock > 0 && (
          <span className={cn('tabular-nums', low ? 'text-warning-text' : 'text-primary')}>
            <span className="font-semibold">{stock}</span> left
          </span>
        )}
      </div>
      {counted && (
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-active"
          role="meter"
          aria-label="Stock level"
          aria-valuemin={0}
          aria-valuemax={STOCK_BAR_FULL}
          aria-valuenow={Math.min(stock, STOCK_BAR_FULL)}
        >
          <div
            className={cn('h-full rounded-full', low ? 'bg-warning' : 'bg-accent-text')}
            style={{ width: `${pct * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}
