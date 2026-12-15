import { useState } from 'react';
import { Plus, Store, Truck } from 'lucide-react';
import { AttributionControl, CircleMarker, MapContainer, TileLayer, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { EmptyState, Field, Modal, Skeleton } from '@/components/ui';
import Table from '@/components/Table';
import { Card } from '@/components/shadcn/card';
import { Switch } from '@/components/shadcn/switch';
import { Input } from '@/components/shadcn/input';
import { cn } from '@/lib/utils';
import { useApi } from '@/lib/api';
import { money, useFetch } from '@/lib/hooks';
import { usePageFocus } from '@/lib/usePageFocus';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { toast } from '@/components/Toast';

/*
  Delivery zones — built to the Maritime "Delivery zones" artboard in Paper:
    header (title · Add zone)
    → zones table (swatch · name + areas · fee · takes · orders · on/off)
    → Coverage (a real map of where orders go) + "How <agent> answers" preview.
  Data: /delivery-zones, /business.
*/

// Zone swatches, darkest (closest to the store) to lightest.
const SWATCH = [
  'bg-accent',
  'bg-accent-text',
  'bg-(--navy-400)',
  'bg-accent-subtle-border',
  'bg-surface-active border border-border-strong',
];

const takes = (z) =>
  z.maxDays === 0
    ? 'Same day'
    : z.minDays === z.maxDays
      ? `${z.maxDays} day${z.maxDays === 1 ? '' : 's'}`
      : `${z.minDays}–${z.maxDays} days`;
const feeText = (z) => (z.fee ? money(z.fee) : 'Free');

/** A place name to use in the preview question: a city inside brackets ("Oyo (Ibadan)" → "Ibadan"), else the first area. */
function samplePlace(zones) {
  const outside = zones.find((z) => z.active && z.type !== 'pickup' && z.areas?.some((a) => /\(([^)]+)\)/.test(a)));
  if (outside) return { zone: outside, place: outside.areas.find((a) => /\(/.test(a)).match(/\(([^)]+)\)/)[1] };
  const any = zones.find((z) => z.active && z.type !== 'pickup' && z.areas?.length);
  return any ? { zone: any, place: any.areas[0] } : null;
}

export default function Delivery() {
  const headingRef = usePageFocus();
  useDocumentTitle('Delivery zones');
  const api = useApi();

  const zones = useFetch('/delivery-zones');
  const business = useFetch('/business');
  const agentName = business.data?.agent?.displayName || 'AI';
  const [editing, setEditing] = useState(null); // a zone, or {} for a new one

  const list = zones.data || [];
  const totalOrders = list.reduce((s, z) => s + (z.ordersLast30 || 0), 0);

  const toggle = async (z, active) => {
    zones.setData((l) => l.map((x) => (x._id === z._id ? { ...x, active } : x)));
    try {
      await api(`/delivery-zones/${z._id}`, { method: 'PATCH', body: { active } });
    } catch (e) {
      zones.reload();
      toast.error(`Couldn't update ${z.name}. ${e.message}`);
    }
  };

  // The swatch follows the zone's place in your list (closest first), not the current sort.
  const swatchOf = (z) => SWATCH[Math.min(Math.max(0, list.indexOf(z)), SWATCH.length - 1)];

  const columns = [
    {
      id: 'swatch',
      header: () => <span className="sr-only">Colour</span>,
      enableSorting: false,
      cell: ({ row: { original: z } }) => (
        <span
          aria-hidden="true"
          className={cn('block size-3 rounded-[3px]', z.active !== false ? swatchOf(z) : 'border border-border-strong')}
        />
      ),
      meta: { th: 'w-8 pl-4', td: 'py-3.5 pl-4' },
    },
    {
      id: 'zone',
      header: 'Zone',
      accessorKey: 'name',
      cell: ({ row: { original: z } }) => {
        const on = z.active !== false;
        const areas = z.areas?.length > 4 ? `${z.areas.slice(0, 3).join(', ')} + more` : (z.areas || []).join(', ');
        return (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setEditing(z);
            }}
            className="focus-ring block rounded-chip text-left"
          >
            <span
              className={cn(
                'flex items-center gap-1.5 text-meta font-semibold',
                on ? 'text-primary' : 'text-secondary'
              )}
            >
              {z.type === 'pickup' && <Store size={13} aria-hidden="true" />}
              {z.name}
            </span>
            <span className={cn('block text-caption', on ? 'text-accent-text' : 'text-tertiary')}>
              {areas}
              {z.hours && ` · ${z.hours}`}
            </span>
          </button>
        );
      },
      meta: { th: 'px-3', td: 'px-3 py-3.5' },
    },
    {
      id: 'fee',
      header: 'Fee',
      accessorFn: (z) => z.fee || 0,
      cell: ({ row: { original: z } }) => (
        <span className={z.fee ? 'text-primary' : 'text-success-text'}>{feeText(z)}</span>
      ),
      meta: {
        align: 'right',
        th: 'px-3',
        td: 'px-3 py-3.5 text-right text-meta font-semibold whitespace-nowrap tabular-nums',
      },
    },
    {
      id: 'takes',
      header: 'Takes',
      accessorFn: (z) => z.maxDays ?? 0,
      cell: ({ row }) => takes(row.original),
      meta: { th: 'px-3', td: 'px-3 py-3.5 text-meta whitespace-nowrap text-secondary' },
    },
    {
      id: 'orders',
      header: 'Orders',
      accessorFn: (z) => z.ordersLast30 || 0,
      sortDescFirst: true,
      meta: { align: 'right', th: 'px-3', td: 'px-3 py-3.5 text-right text-meta text-primary tabular-nums' },
    },
    {
      id: 'on',
      header: () => <span className="sr-only">On</span>,
      enableSorting: false,
      cell: ({ row: { original: z } }) => (
        // Toggling the switch shouldn't also open the zone.
        <span className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <Switch
            checked={z.active !== false}
            onCheckedChange={(v) => toggle(z, v)}
            aria-label={`${agentName} offers ${z.name}`}
          />
        </span>
      ),
      meta: { th: 'w-16 px-4', td: 'px-4 py-3.5 text-right' },
    },
  ];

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
              Delivery zones
            </h1>
            <p className="mt-0.5 text-meta text-tertiary">
              Where you deliver, what it costs and how long it takes. {agentName} quotes these to customers.
            </p>
          </div>
          <button type="button" className="btn-primary" onClick={() => setEditing({})}>
            <Plus size={16} aria-hidden="true" /> Add zone
          </button>
        </header>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* ── Zones table ── */}
          <Card as="section" padding="none" aria-label="Zones">
            {zones.loading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 rounded-control" />
                ))}
              </div>
            ) : !list.length ? (
              <EmptyState
                size="sm"
                icon={Truck}
                title="No delivery zones yet"
                hint={`Add the areas you deliver to so ${agentName} can quote delivery.`}
                action={
                  <button type="button" className="btn-primary btn-sm" onClick={() => setEditing({})}>
                    Add zone
                  </button>
                }
                className="py-12"
              />
            ) : (
              <Table
                data={list}
                columns={columns}
                caption="Delivery zones"
                minWidth={640}
                headRowClassName="border-b border-border"
                headerCellClassName="bg-surface-sunken/60"
                className="pt-2"
                selectedId={editing?._id}
                onRowClick={(z) => setEditing(z)}
                rowClassName={() => 'bg-surface hover:bg-surface-hover'}
              />
            )}
          </Card>

          <div className="grid gap-4">
            <Coverage zones={list} total={totalOrders} loading={zones.loading} />
            <HowAgentAnswers zones={list} agentName={agentName} />
          </div>
        </div>
      </div>

      {editing && (
        <ZoneModal
          zone={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            zones.reload();
          }}
        />
      )}
    </div>
  );
}

/* ───────────────────────────── Coverage ───────────────────────────── */

/*
  Zones only store area names, so the map places them from this lookup (approximate city or
  district centres). An area that isn't listed here simply gets no circle.
*/
const PLACES = {
  lekki: [6.4474, 3.4723],
  ajah: [6.4698, 3.5852],
  vi: [6.4281, 3.4219],
  'victoria island': [6.4281, 3.4219],
  ikoyi: [6.4549, 3.4366],
  'lagos island': [6.4541, 3.3947],
  ikeja: [6.6018, 3.3515],
  yaba: [6.5095, 3.3711],
  surulere: [6.5, 3.35],
  gbagada: [6.554, 3.388],
  ikorodu: [6.6194, 3.5105],
  ogun: [7.1475, 3.3619],
  abeokuta: [7.1475, 3.3619],
  oyo: [7.3775, 3.947],
  ibadan: [7.3775, 3.947],
  osun: [7.7827, 4.5418],
  ondo: [7.2571, 5.2058],
  ekiti: [7.6233, 5.221],
  abuja: [9.0765, 7.3986],
  'port harcourt': [4.8156, 7.0498],
  enugu: [6.4584, 7.5464],
  kano: [12.0022, 8.592],
  'benin city': [6.335, 5.6037],
};
// "Oyo (Ibadan)" → tries "oyo (ibadan)", then "ibadan", then "oyo".
const placeOf = (area) => {
  const a = area.toLowerCase().trim();
  const inner = a.match(/\(([^)]+)\)/)?.[1]?.trim();
  return PLACES[a] || (inner && PLACES[inner]) || PLACES[a.replace(/\s*\(.*\)/, '')] || null;
};
// Admiralty Way, Lekki (the demo store). Will come from the business address once it has one.
const STORE = [6.4402, 3.4683];
const LAGOS = [6.52, 3.42];

// Circle colours follow the zone's swatch in the table above (same order as SWATCH).
const ZONE_PATH = [
  'fill-accent stroke-accent',
  'fill-accent-text stroke-accent-text',
  'fill-(--navy-400) stroke-(--navy-400)',
  'fill-accent-subtle-border stroke-accent-subtle-border',
];

/**
 * A real map (Leaflet + CARTO tiles) of where orders go: one circle per delivery area, coloured
 * by zone and sized by the zone's orders, plus the store. The sentence under it says it in words.
 */
function Coverage({ zones, total, loading }) {
  const ranked = zones.filter((z) => z.type !== 'pickup').sort((a, b) => (b.ordersLast30 || 0) - (a.ordersLast30 || 0));
  const top = ranked[0];
  const share = top && total ? Math.round(((top.ordersLast30 || 0) / total) * 100) : 0;
  const most = Math.max(1, ...ranked.map((z) => z.ordersLast30 || 0));
  const points = zones.flatMap((z, i) =>
    z.type === 'pickup' || !z.active
      ? []
      : (z.areas || [])
          .map((area) => ({
            key: `${z._id}-${area}`,
            area,
            zone: z,
            at: placeOf(area),
            cls: ZONE_PATH[Math.min(i, ZONE_PATH.length - 1)],
          }))
          .filter((p) => p.at)
  );

  return (
    <Card as="section" aria-labelledby="coverage">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="coverage" className="text-body font-semibold text-primary">
          Coverage
        </h2>
        <span className="text-caption text-accent-text">Last 30 days</span>
      </div>

      {loading ? (
        <Skeleton className="h-48 rounded-control" />
      ) : (
        // `isolate` keeps Leaflet's high z-index panes from sitting above menus and modals.
        <div
          role="region"
          aria-label="Map of delivery areas"
          className="isolate h-48 overflow-hidden rounded-control border border-border"
        >
          <MapContainer
            center={LAGOS}
            zoom={10}
            scrollWheelZoom={false}
            attributionControl={false}
            className="size-full bg-surface-active"
          >
            <TileLayer
              url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
              subdomains="abcd"
              maxZoom={19}
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
            />
            <AttributionControl position="bottomright" prefix={false} />
            {points.map((p) => (
              <CircleMarker
                key={p.key}
                center={p.at}
                radius={6 + 10 * Math.sqrt((p.zone.ordersLast30 || 0) / most)}
                pathOptions={{ className: p.cls, weight: 1.5, fillOpacity: 0.35 }}
              >
                <Tooltip direction="top">
                  <span className="font-semibold">{p.area}</span> · {p.zone.name} · {p.zone.ordersLast30 || 0} orders
                </Tooltip>
              </CircleMarker>
            ))}
            <CircleMarker
              center={STORE}
              radius={7}
              pathOptions={{ className: 'fill-warning stroke-white', weight: 2.5, fillOpacity: 1 }}
            >
              <Tooltip direction="top" permanent offset={[0, -8]}>
                Your store
              </Tooltip>
            </CircleMarker>
          </MapContainer>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2 text-caption">
        <span className="text-secondary">{top ? `${share}% of orders go to ${top.name}` : 'No orders yet'}</span>
        <span className="font-bold text-primary tabular-nums">{total} orders</span>
      </div>
    </Card>
  );
}

/* ───────────────────────────── How the agent answers ───────────────────────────── */

/** A live preview: the agent's answer, built from the zones exactly as they're set now. */
function HowAgentAnswers({ zones, agentName }) {
  const sample = samplePlace(zones);
  return (
    <Card as="section" variant="navy" aria-labelledby="how-answers">
      <h2 id="how-answers" className="text-caption font-semibold tracking-wide uppercase opacity-75">
        How {agentName} answers
      </h2>
      {sample ? (
        <div className="mt-3 space-y-2">
          <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-xs bg-white/12 px-3 py-2 text-meta font-medium">
            How much is delivery to {sample.place}?
          </p>
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-xs bg-surface px-3 py-2 text-meta text-primary">
            {sample.zone.fee
              ? `Delivery to ${sample.place} is ${money(sample.zone.fee)}`
              : `Delivery to ${sample.place} is free`}{' '}
            and takes {takes(sample.zone).toLowerCase()}. Want me to add it to your order?
          </p>
        </div>
      ) : (
        <p className="mt-3 text-meta opacity-80">Switch on a zone to see how {agentName} quotes delivery.</p>
      )}
      <p className="mt-3 text-caption opacity-75">Changes here apply to {agentName}'s next reply.</p>
    </Card>
  );
}

/* ───────────────────────────── Add / edit ───────────────────────────── */

function ZoneModal({ zone, onClose, onSaved }) {
  const api = useApi();
  const isNew = !zone._id;
  const [f, setF] = useState({
    name: zone.name || '',
    areas: (zone.areas || []).join(', '),
    fee: zone.fee ?? '',
    minDays: zone.minDays ?? 1,
    maxDays: zone.maxDays ?? 2,
    pickup: zone.type === 'pickup',
    hours: zone.hours || '',
  });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const valid = f.name.trim() && f.areas.trim();

  const submit = async (e) => {
    e?.preventDefault();
    if (!valid) return;
    setSaving(true);
    const min = Math.max(0, Number(f.minDays) || 0);
    const body = {
      name: f.name.trim(),
      areas: f.areas
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      fee: Math.max(0, Number(f.fee) || 0),
      minDays: min,
      maxDays: Math.max(min, Number(f.maxDays) || 0),
      type: f.pickup ? 'pickup' : undefined,
      hours: f.pickup ? f.hours.trim() : undefined,
    };
    try {
      await api(isNew ? '/delivery-zones' : `/delivery-zones/${zone._id}`, { method: isNew ? 'POST' : 'PATCH', body });
      toast.success(isNew ? `${body.name} added` : `${body.name} saved`);
      onSaved();
    } catch (err) {
      toast.error(`Couldn't save. ${err.message}`);
      setSaving(false);
    }
  };

  const remove = async () => {
    try {
      await api(`/delivery-zones/${zone._id}`, { method: 'DELETE' });
      toast.success(`${zone.name} removed`);
      onSaved();
    } catch (err) {
      toast.error(`Couldn't remove. ${err.message}`);
    }
  };

  return (
    <Modal
      title={isNew ? 'Add a delivery zone' : `Edit ${zone.name}`}
      onClose={onClose}
      width="max-w-lg"
      footer={
        <>
          {isNew ? (
            <span />
          ) : (
            <button type="button" className="btn-tertiary text-danger-text" onClick={remove}>
              Remove zone
            </button>
          )}
          <div className="flex gap-2">
            <button type="button" className="btn-tertiary" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={submit} disabled={!valid || saving}>
              {saving ? 'Saving…' : isNew ? 'Add zone' : 'Save'}
            </button>
          </div>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Zone name" className="sm:col-span-2">
          <Input value={f.name} onChange={set('name')} placeholder="Lagos Island" autoFocus />
        </Field>
        <Field
          label={f.pickup ? 'Pickup address' : 'Areas'}
          hint={f.pickup ? undefined : 'Separate with commas. The AI matches customers to these.'}
          className="sm:col-span-2"
        >
          <Input
            value={f.areas}
            onChange={set('areas')}
            placeholder={f.pickup ? 'Admiralty Way, Lekki' : 'Lekki, Ajah, VI, Ikoyi'}
          />
        </Field>
        <Field label="Fee (₦)" hint="0 = free">
          <Input type="number" inputMode="numeric" min="0" value={f.fee} onChange={set('fee')} placeholder="3000" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="From (days)">
            <Input
              type="number"
              inputMode="numeric"
              min="0"
              value={f.minDays}
              onChange={set('minDays')}
              placeholder="1"
            />
          </Field>
          <Field label="To (days)">
            <Input
              type="number"
              inputMode="numeric"
              min="0"
              value={f.maxDays}
              onChange={set('maxDays')}
              placeholder="3"
            />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-meta text-secondary sm:col-span-2">
          <Switch checked={f.pickup} onCheckedChange={set('pickup')} aria-label="Customers collect from your store" />
          Customers collect from your store (pickup)
        </label>
        {f.pickup && (
          <Field label="Opening days / hours" className="sm:col-span-2">
            <Input value={f.hours} onChange={set('hours')} placeholder="Mon–Sat" />
          </Field>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}
