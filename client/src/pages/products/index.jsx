import { useMemo, useState } from 'react';
import { LayoutGrid, List, Plus, Search, TriangleAlert } from 'lucide-react';
import { EmptyState, Field, Modal, Skeleton } from '@/components/ui';
import Table from '@/components/Table';
import { Switch } from '@/components/shadcn/switch';
import { Card } from '@/components/shadcn/card';
import { Input } from '@/components/shadcn/input';
import { Textarea } from '@/components/shadcn/textarea';
import { cn } from '@/lib/utils';
import { useApi } from '@/lib/api';
import { money, useFetch } from '@/lib/hooks';
import { isLowStock } from '@/lib/stock';
import { usePageFocus } from '@/lib/usePageFocus';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { toast } from '@/components/Toast';

/*
  Products — built to the Maritime "Products" artboard in Paper:
    header (title · search · Add product)
    → low-stock banner → category chips
    → card grid (photo · name + on/off · category · SKU · price · stock bar · one-line insight)
    → "Add a product" card.
  Data: /products (GET, POST, PATCH), /orders (for "sold this month"), /business.
*/

const MONTH = 30 * 86400000;
const WEEK = 7 * 86400000;
// The stock bar is full at this many units.
const STOCK_BAR_FULL = 16;

// Placeholder "fabric" art for products without a photo, picked by position so each card differs.
const SWATCHES = [
  'linear-gradient(135deg, #2e7d4f 0 25%, #e8642c 25% 50%, #f5c518 50% 75%, #0f2a4a 75%)',
  'repeating-linear-gradient(135deg, #24408e 0 12px, #ffffff 12px 17px)',
  'repeating-linear-gradient(0deg, #5a2a12 0 7px, #d9822b 7px 10px)',
  'repeating-linear-gradient(90deg, #8c1d3c 0 9px, #e8b923 9px 11px)',
  'linear-gradient(#efe9e1, #efe9e1)',
];

export default function Products() {
  const headingRef = usePageFocus();
  useDocumentTitle('Products');
  const api = useApi();

  const products = useFetch('/products', { interval: 60000 });
  const orders = useFetch('/orders', { interval: 60000 });
  const business = useFetch('/business');
  const agentName = business.data?.agent?.displayName || 'your AI agent';

  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [view, setView] = useState('grid');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [editing, setEditing] = useState(null); // a product, or {} for a new one

  const all = products.data || [];

  // Units sold per product name: this month and this week (paid or delivered orders).
  const sold = useMemo(() => {
    const now = Date.now();
    const month = {};
    const week = {};
    for (const o of orders.data || []) {
      if (o.status !== 'paid' && o.status !== 'fulfilled') continue;
      const age = now - new Date(o.paidAt || o.createdAt).getTime();
      for (const it of o.items || []) {
        if (age < MONTH) month[it.name] = (month[it.name] || 0) + (it.quantity || 1);
        if (age < WEEK) week[it.name] = (week[it.name] || 0) + (it.quantity || 1);
      }
    }
    return { month, week };
  }, [orders.data]);
  const topSeller = Object.entries(sold.month).sort((a, b) => b[1] - a[1])[0]?.[0];

  const categories = [...new Set(all.map((p) => p.category).filter(Boolean))];
  const term = q.trim().toLowerCase();
  const shown = all
    .map((p, i) => ({ p, swatch: SWATCHES[i % SWATCHES.length] }))
    .filter(({ p }) => !category || p.category === category)
    .filter(({ p }) => !lowStockOnly || isLowStock(p))
    .filter(
      ({ p }) =>
        !term || `${p.name} ${p.sku || ''} ${p.category || ''} ${p.description || ''}`.toLowerCase().includes(term)
    );

  const low = all.filter(isLowStock);

  const toggle = async (p, active) => {
    products.setData((list) => list.map((x) => (x._id === p._id ? { ...x, active } : x)));
    try {
      await api(`/products/${p._id}`, { method: 'PATCH', body: { active } });
      toast.success(active ? `${agentName} can sell ${p.name} again` : `${p.name} is paused`);
    } catch (e) {
      products.reload();
      toast.error(`Couldn't update ${p.name}. ${e.message}`);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="page-wrap px-4 pt-6 pb-16 sm:px-6 lg:px-8">
        {/* ── Header ── */}
        <header className="flex flex-wrap items-start justify-between gap-4 pb-5">
          <div className="min-w-0">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="text-heading font-bold tracking-tight text-primary outline-none"
            >
              Products
            </h1>
            <p className="mt-0.5 text-meta text-tertiary">
              {agentName === 'your AI agent' ? 'Your AI agent' : agentName} only sells what's switched on here, at these
              prices.
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <label className="flex h-10 flex-1 items-center gap-2 rounded-xs border border-border bg-surface px-3 shadow-xs transition-colors focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--accent-subtle-border)] sm:w-56 sm:flex-none">
              <Search size={15} className="shrink-0 text-icon" aria-hidden="true" />
              <input
                id="global-search"
                type="search"
                aria-label="Search products"
                placeholder="Search products"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && (setQ(''), e.currentTarget.blur())}
                className="min-w-0 flex-1 bg-transparent text-meta text-primary outline-none placeholder:text-tertiary [&::-webkit-search-cancel-button]:hidden"
              />
            </label>
            <div
              role="group"
              aria-label="Product view"
              className="inline-flex h-10 shrink-0 items-center gap-0.5 rounded-control border border-border bg-surface-sunken p-1"
            >
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={view === 'grid'}
                onClick={() => setView('grid')}
                className={cn(
                  'focus-ring grid size-8 place-items-center rounded-sm transition-colors',
                  view === 'grid' ? 'bg-surface text-primary shadow-xs' : 'text-secondary hover:text-primary'
                )}
              >
                <LayoutGrid size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={view === 'list'}
                onClick={() => setView('list')}
                className={cn(
                  'focus-ring grid size-8 place-items-center rounded-sm transition-colors',
                  view === 'list' ? 'bg-surface text-primary shadow-xs' : 'text-secondary hover:text-primary'
                )}
              >
                <List size={16} aria-hidden="true" />
              </button>
            </div>
            <button type="button" className="btn-primary" onClick={() => setEditing({})}>
              <Plus size={16} aria-hidden="true" /> Add product
            </button>
          </div>
        </header>

        {/* ── Category chips ── */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Filter by category" className="flex flex-wrap gap-2">
            {[{ key: '', label: 'All', count: all.length }, ...categories.map((c) => ({ key: c, label: c }))].map(
              (c) => {
                const active = category === c.key;
                return (
                  <button
                    key={c.key || 'all'}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCategory(c.key)}
                    className={cn(
                      'focus-ring inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-meta font-medium transition-colors',
                      active
                        ? 'border-accent bg-accent text-on-accent'
                        : 'border-border bg-surface text-secondary hover:border-border-strong hover:text-primary'
                    )}
                  >
                    {c.label}
                    {c.count !== undefined && (
                      <span className={active ? 'opacity-80' : 'text-tertiary'}>{c.count}</span>
                    )}
                  </button>
                );
              }
            )}
          </div>
          {low.length > 0 && (
            <button
              type="button"
              aria-pressed={lowStockOnly}
              onClick={() => setLowStockOnly((value) => !value)}
              className={cn(
                'focus-ring inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-meta font-semibold transition-colors',
                lowStockOnly
                  ? 'border-warning bg-warning-subtle text-warning-text'
                  : 'border-warning-border bg-surface text-warning-text hover:bg-warning-subtle'
              )}
            >
              <TriangleAlert size={14} aria-hidden="true" />
              Low stock <span className="tabular-nums">{low.length}</span>
            </button>
          )}
        </div>

        {/* ── Grid ── */}
        {products.loading ? (
          view === 'grid' ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-72 rounded-card" />
              ))}
            </div>
          ) : (
            <div className="space-y-2 rounded-card border border-border bg-surface p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 rounded-control" />
              ))}
            </div>
          )
        ) : !shown.length && term ? (
          <EmptyState icon={Search} title="No matches" hint="Try a different name, SKU or category." />
        ) : view === 'list' ? (
          <ProductList rows={shown} onEdit={setEditing} onToggle={toggle} />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map(({ p, swatch }) => (
              <li key={p._id}>
                <ProductCard
                  p={p}
                  swatch={swatch}
                  soldMonth={sold.month[p.name] || 0}
                  soldWeek={sold.week[p.name] || 0}
                  top={p.name === topSeller}
                  agentName={agentName}
                  onToggle={(v) => toggle(p, v)}
                  onEdit={() => setEditing(p)}
                />
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => setEditing({})}
                className="focus-ring flex h-full min-h-72 w-full flex-col items-center justify-center rounded-card border border-dashed border-border-strong bg-surface/60 p-6 text-center transition-colors hover:border-accent hover:bg-surface"
              >
                <span className="grid size-10 place-items-center rounded-full bg-accent-subtle text-primary">
                  <Plus size={18} aria-hidden="true" />
                </span>
                <span className="mt-3 text-meta font-semibold text-primary">Add a product</span>
                <span className="mt-1 text-caption text-tertiary">Or paste an Instagram post link</span>
              </button>
            </li>
          </ul>
        )}
      </div>

      {editing && (
        <ProductModal
          product={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            products.reload();
          }}
        />
      )}
    </div>
  );
}

function ProductList({ rows, onEdit, onToggle }) {
  const columns = [
    {
      id: 'product',
      header: 'Product',
      accessorFn: ({ p }) => p.name,
      cell: ({
        row: {
          original: { p, swatch },
        },
      }) => (
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => onEdit(p)}
            aria-label={`Edit ${p.name}`}
            className="focus-ring size-10 shrink-0 overflow-hidden rounded-control"
          >
            {p.imageUrl || p.image ? (
              <img src={p.imageUrl || p.image} alt="" className="size-full object-cover" />
            ) : (
              <span aria-hidden="true" className="block size-full" style={{ background: swatch }} />
            )}
          </button>
          <button
            type="button"
            onClick={() => onEdit(p)}
            className="focus-ring min-w-0 truncate rounded-sm text-left font-semibold text-primary"
          >
            {p.name}
          </button>
        </div>
      ),
      meta: { th: 'px-4', td: 'px-4 py-2.5' },
    },
    {
      id: 'category',
      header: 'Category',
      accessorFn: ({ p }) => p.category || '',
      cell: ({
        row: {
          original: { p },
        },
      }) => p.category || '—',
      meta: { th: 'px-4', td: 'px-4 py-2.5' },
    },
    {
      id: 'price',
      header: 'Price',
      accessorFn: ({ p }) => p.price || 0,
      cell: ({
        row: {
          original: { p },
        },
      }) => money(p.price),
      meta: { align: 'right', th: 'px-4', td: 'px-4 py-2.5 text-right font-semibold tabular-nums' },
    },
    {
      id: 'stock',
      header: 'Stock',
      accessorFn: ({ p }) => p.stock ?? -1,
      cell: ({
        row: {
          original: { p },
        },
      }) => (typeof p.stock !== 'number' ? 'Made to order' : `${p.stock} in stock`),
      meta: { th: 'px-4', td: 'px-4 py-2.5 whitespace-nowrap' },
    },
    {
      id: 'availability',
      header: 'Availability',
      accessorFn: ({ p }) => p.active !== false,
      enableSorting: false,
      cell: ({
        row: {
          original: { p },
        },
      }) => {
        const on = p.active !== false;
        return (
          <Switch
            checked={on}
            onCheckedChange={(v) => onToggle(p, v)}
            aria-label={`${on ? 'Pause' : 'Enable'} ${p.name}`}
          />
        );
      },
      meta: { th: 'w-32 px-4', td: 'px-4 py-2.5' },
    },
  ];

  return (
    <Card as="section" padding="none" aria-label="Products list">
      <Table
        data={rows}
        columns={columns}
        getRowId={({ p }) => p._id}
        caption="Products"
        minWidth={620}
        className="pt-2"
      />
    </Card>
  );
}

/* ───────────────────────────── Card ───────────────────────────── */

/** One short line of what matters about a product right now. */
function insight(p, { soldMonth, soldWeek, top, agentName }) {
  if (p.active === false)
    return `Paused${p.askedThisWeek ? ` · ${p.askedThisWeek} ${p.askedThisWeek === 1 ? 'person' : 'people'} asked this week` : ''}`;
  if (typeof p.stock === 'number' && p.stock > 0 && isLowStock(p)) {
    const perDay = soldMonth / 30;
    return perDay > 0 ? `Runs out in about ${Math.max(1, Math.round(p.stock / perDay))} days` : 'Running low';
  }
  if (p.stock === 0) return 'Out of stock';
  if (top && soldMonth) return `Sold ${soldMonth} this month · ${agentName}'s top seller`;
  if (p.stock == null && p.leadTimeDays) return `Ready in about ${p.leadTimeDays} days`;
  if (soldWeek) return `Sold ${soldWeek} this week`;
  // Fall back to the description's last phrase, e.g. "gold or coral".
  const tail = (p.description || '').replace(/\.$/, '').split(',').at(-1).trim();
  return tail ? tail[0].toUpperCase() + tail.slice(1) : '';
}

function ProductCard({ p, swatch, onToggle, onEdit, ...ctx }) {
  const on = p.active !== false;
  const counted = typeof p.stock === 'number';
  const low = isLowStock(p);
  const pct = counted ? Math.min(p.stock, STOCK_BAR_FULL) / STOCK_BAR_FULL : 0;
  const photo = p.imageUrl || p.image;

  return (
    <Card
      as="article"
      padding="none"
      className={cn('flex h-full flex-col transition-shadow hover:shadow-sm', !on && 'opacity-90')}
    >
      <button type="button" onClick={onEdit} className="focus-ring block" aria-label={`Edit ${p.name}`}>
        {photo ? (
          <img src={photo} alt="" className={cn('h-36 w-full object-cover', !on && 'grayscale')} />
        ) : (
          <div
            aria-hidden="true"
            className={cn('h-36 w-full', !on && 'opacity-60 grayscale')}
            style={{ background: swatch }}
          />
        )}
      </button>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <button type="button" onClick={onEdit} className="focus-ring min-w-0 rounded-chip text-left">
            <h2 className={cn('truncate text-meta font-semibold', on ? 'text-primary' : 'text-secondary')}>{p.name}</h2>
            <p className="truncate text-caption text-tertiary">{[p.category, p.sku].filter(Boolean).join(' · ')}</p>
          </button>
          <Switch
            checked={on}
            onCheckedChange={onToggle}
            aria-label={`${ctx.agentName} can sell ${p.name}`}
            className="mt-0.5 shrink-0"
          />
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-2">
          <span className={cn('text-body-lg font-bold tabular-nums', on ? 'text-primary' : 'text-secondary')}>
            {money(p.price)}
          </span>
          <span className="text-caption whitespace-nowrap">
            {!counted ? (
              <span className="font-semibold text-primary">Made to order</span>
            ) : p.stock === 0 ? (
              <span className="font-semibold text-danger-text">Out of stock</span>
            ) : low ? (
              <span className="font-semibold text-warning-text">{p.stock} left</span>
            ) : (
              <span className="text-tertiary">
                <span className="font-semibold text-primary">{p.stock}</span> in stock
              </span>
            )}
          </span>
        </div>

        {/* Stock bar: navy when healthy, orange when low, dashed for made-to-order. */}
        {counted ? (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-active" aria-hidden="true">
            <div
              className={cn('h-full rounded-full', low ? 'bg-warning' : 'bg-accent-text')}
              style={{ width: `${pct * 100}%` }}
            />
          </div>
        ) : (
          <div className="mt-2 h-1.5 border-t-2 border-dashed border-border-strong" aria-hidden="true" />
        )}

        <p className="mt-3 border-t border-border-subtle pt-3 text-caption text-tertiary">{insight(p, ctx) || ' '}</p>
      </div>
    </Card>
  );
}

/* ───────────────────────────── Add / edit ───────────────────────────── */

function ProductModal({ product, categories, onClose, onSaved }) {
  const api = useApi();
  const isNew = !product._id;
  const [f, setF] = useState({
    name: product.name || '',
    price: product.price ?? '',
    category: product.category || '',
    sku: product.sku || '',
    stock: product.stock ?? '',
    description: product.description || '',
    imageUrl: product.imageUrl || '',
    active: product.active !== false,
  });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));

  const valid = f.name.trim() && Number(f.price) > 0;

  const submit = async (e) => {
    e?.preventDefault();
    if (!valid) return;
    setSaving(true);
    const body = {
      name: f.name.trim(),
      price: Number(f.price),
      category: f.category.trim() || undefined,
      sku: f.sku.trim() || undefined,
      // Blank stock = made to order (no count kept).
      stock: f.stock === '' ? null : Math.max(0, Number(f.stock)),
      description: f.description.trim(),
      imageUrl: f.imageUrl.trim() || undefined,
      active: f.active,
    };
    try {
      await api(isNew ? '/products' : `/products/${product._id}`, { method: isNew ? 'POST' : 'PATCH', body });
      toast.success(isNew ? `${body.name} added` : `${body.name} saved`);
      onSaved();
    } catch (err) {
      toast.error(`Couldn't save. ${err.message}`);
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isNew ? 'Add a product' : `Edit ${product.name}`}
      onClose={onClose}
      width="max-w-lg"
      footer={
        <>
          <label className="flex items-center gap-2 text-meta text-secondary">
            <Switch checked={f.active} onCheckedChange={set('active')} aria-label="Available to sell" />
            Available to sell
          </label>
          <div className="flex gap-2">
            <button type="button" className="btn-tertiary" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={submit} disabled={!valid || saving}>
              {saving ? 'Saving…' : isNew ? 'Add product' : 'Save'}
            </button>
          </div>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <Input value={f.name} onChange={set('name')} placeholder="Ankara Wrap Dress" autoFocus />
        </Field>
        <Field label="Price (₦)">
          <Input
            type="number"
            inputMode="numeric"
            min="0"
            value={f.price}
            onChange={set('price')}
            placeholder="18500"
          />
        </Field>
        <Field label="In stock" hint="Leave blank if it's made to order.">
          <Input type="number" inputMode="numeric" min="0" value={f.stock} onChange={set('stock')} placeholder="12" />
        </Field>
        <Field label="Category">
          <Input value={f.category} onChange={set('category')} placeholder="Dresses" list="product-categories" />
        </Field>
        <datalist id="product-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Field label="SKU (optional)">
          <Input value={f.sku} onChange={set('sku')} placeholder="ANK-WD" />
        </Field>
        <Field
          label="Description"
          hint="The AI agent uses this to answer questions about it."
          className="sm:col-span-2"
        >
          <Textarea
            rows={3}
            value={f.description}
            onChange={set('description')}
            placeholder="Sizes, colours, materials…"
          />
        </Field>
        <Field label="Photo or Instagram post link (optional)" className="sm:col-span-2">
          <Input type="url" value={f.imageUrl} onChange={set('imageUrl')} placeholder="https://" />
        </Field>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}
