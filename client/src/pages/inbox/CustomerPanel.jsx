import { useEffect, useState } from 'react';
import { ChevronRight, Plus, X } from 'lucide-react';
import { useApi } from '../../lib/api';
import { money } from '../../lib/hooks';
import { Avatar, Button, Field, Modal } from '../../components/ui';
import { Badge } from '@/components/shadcn/badge';
import { Textarea } from '@/components/shadcn/textarea';
import { Toggle } from '@/components/shadcn/toggle';
import { toast } from '../../components/Toast';
import { formatPhone } from '../../lib/format';
import { cn } from '@/lib/utils';

// Status: outline badge with a coloured dot — calm, and the dot carries the colour.
const STATUS = {
  paid: ['Paid', 'bg-success'],
  fulfilled: ['Fulfilled', 'bg-icon'],
  pending_payment: ['Awaiting payment', 'bg-warning'],
  failed: ['Failed', 'bg-danger'],
  cancelled: ['Cancelled', 'bg-icon-muted'],
};

export function OrderStatus({ status }) {
  const [label, dot] = STATUS[status] || [status, 'bg-icon-muted'];
  return (
    <Badge variant="outline" className="gap-1.5 text-secondary">
      <span className={cn('size-1.5 rounded-full', dot)} aria-hidden="true" />
      {label}
    </Badge>
  );
}

function Heading({ children }) {
  return <h3 className="text-caption font-medium tracking-wide text-tertiary uppercase">{children}</h3>;
}

/** Docked panel on wide screens. On smaller screens Thread shows <CustomerDetails> in a Drawer instead. */
export default function CustomerPanel(props) {
  return (
    <aside aria-label="Customer details" className="hidden w-72 shrink-0 overflow-y-auto border-l border-border bg-surface lg:block">
      <CustomerDetails {...props} />
    </aside>
  );
}

export function CustomerDetails({ conversation, orders, agentName, onSaved, onOpenOrder }) {
  const api = useApi();
  const cust = conversation.customer || {};
  const name = cust.name || cust.phone || 'Customer';
  const [notes, setNotes] = useState(cust.notes || '');
  const [noteState, setNoteState] = useState('');
  const [adding, setAdding] = useState(false);

  // If the customer record changes underneath us (polling), keep notes in sync unless the user is editing.
  useEffect(() => {
    if (!noteState) setNotes(cust.notes || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cust.notes]);

  // Returns true on success; shows a toast and returns false on failure.
  const save = async (body, failMsg) => {
    try {
      await api(`/customers/${cust._id}`, { method: 'PATCH', body });
      onSaved();
      return true;
    } catch (e) {
      toast.error(`${failMsg}. ${e.message}`);
      return false;
    }
  };

  const saveNotes = async () => {
    if (notes === (cust.notes || '')) return setNoteState('');
    setNoteState('saving');
    if (await save({ notes }, "Couldn't save notes")) {
      setNoteState('saved');
      setTimeout(() => setNoteState(''), 1500);
    } else setNoteState('editing');
  };

  const contact = formatPhone(cust.phone) || (cust.identities?.instagram ? 'Instagram' : '');

  return (
    <>
      <div className="border-b border-border p-5">
        <div className="flex items-center gap-3">
          <Avatar name={name} seed={cust._id} channel={conversation.channel} />
          <div className="min-w-0">
            <h2 className="truncate text-body font-semibold">{name}</h2>
            {contact && <p className="truncate text-meta text-tertiary">{contact}</p>}
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-border bg-surface-sunken px-3 py-2">
            <dt className="text-caption text-tertiary">Spent</dt>
            <dd className="mt-0.5 text-body-lg font-semibold tabular-nums">{money(cust.totalSpent)}</dd>
          </div>
          <div className="rounded-lg border border-border bg-surface-sunken px-3 py-2">
            <dt className="text-caption text-tertiary">Orders</dt>
            <dd className="mt-0.5 text-body-lg font-semibold tabular-nums">{cust.ordersCount || 0}</dd>
          </div>
        </dl>
      </div>

      <div className="space-y-7 p-5">
        <section>
          <div className="mb-2 flex h-7 items-center justify-between">
            <Heading>What we know</Heading>
            <button type="button" onClick={() => setAdding(true)} className="icon-btn-sm -mr-1" aria-label="Add a detail" title="Add a detail">
              <Plus size={14} />
            </button>
          </div>
          {cust.facts?.length ? (
            <dl className="space-y-0.5">
              {cust.facts.map((f) => (
                <div key={f.key} className="group flex min-h-7 items-center justify-between gap-3 text-meta">
                  <dt className="text-tertiary first-letter:uppercase">{f.key.replace(/_/g, ' ')}</dt>
                  <dd className="flex items-center gap-1 text-right font-medium text-primary">
                    {f.value}
                    <button
                      type="button"
                      onClick={() => save({ removeFacts: [f.key] }, "Couldn't remove that detail")}
                      className="icon-btn-sm opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                      aria-label={`Remove ${f.key.replace(/_/g, ' ')}`}
                    >
                      <X size={12} />
                    </button>
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-meta text-tertiary">{agentName} will save details here as they come up in chat.</p>
          )}
        </section>

        <section>
          <div className="mb-2 flex h-7 items-center justify-between">
            <Heading>
              <label htmlFor="customer-notes">Notes</label>
            </Heading>
            <span className="text-caption text-tertiary" aria-live="polite">
              {noteState === 'saving' ? 'Saving…' : noteState === 'saved' ? 'Saved' : ''}
            </span>
          </div>
          <Textarea
            id="customer-notes"
            className="min-h-20 resize-none border-border-strong bg-surface text-meta"
            rows={3}
            placeholder="Only your team sees this"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setNoteState('editing');
            }}
            onBlur={saveNotes}
          />
        </section>

        <section>
          <div className="mb-2 flex h-7 items-center">
            <Heading>Orders</Heading>
          </div>
          {orders.length ? (
            <ul className="-mx-2 space-y-0.5">
              {orders.map((o) => (
                <li key={o._id}>
                  <button type="button" onClick={() => onOpenOrder?.(o)} className="focus-ring group w-full rounded-lg px-2 py-2 text-left transition-colors duration-(--dur-fast) hover:bg-surface-hover">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-meta font-semibold tabular-nums">{money(o.total, o.currency)}</span>
                      <OrderStatus status={o.status} />
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-caption text-tertiary">
                      <span className="truncate">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</span>
                      <ChevronRight size={14} aria-hidden="true" className="ml-auto shrink-0 text-icon-muted opacity-0 transition-opacity duration-(--dur-fast) group-hover:opacity-100" />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-meta text-tertiary">No orders yet.</p>
          )}
        </section>
      </div>

      {adding && <AddDetailModal existing={cust.facts || []} onClose={() => setAdding(false)} onSave={(f) => save({ setFacts: [f] }, "Couldn't save that detail")} />}
    </>
  );
}

const SUGGESTIONS = ['Dress size', 'Shoe size', 'City', 'Birthday', 'Occasion', 'Favourite colour'];

function AddDetailModal({ existing, onClose, onSave }) {
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const taken = new Set(existing.map((f) => f.key.replace(/_/g, ' ').toLowerCase()));
  const replaces = taken.has(key.trim().toLowerCase());

  const submit = async (e) => {
    e.preventDefault();
    if (!key.trim() || !value.trim()) return;
    setBusy(true);
    if (await onSave({ key: key.trim(), value: value.trim() })) {
      toast.success('Detail saved');
      onClose();
    } else setBusy(false);
  };

  return (
    <Modal title="Add a detail" onClose={onClose} width="max-w-sm">
      <form onSubmit={submit} className="space-y-5">
        <Field label="Detail">
          <input autoFocus className="input" placeholder="e.g. Dress size" value={key} onChange={(e) => setKey(e.target.value)} />
        </Field>
        <div className="-mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Suggestions">
          {SUGGESTIONS.filter((s) => !taken.has(s.toLowerCase())).map((s) => (
            <Toggle
              key={s}
              variant="outline"
              size="sm"
              pressed={key === s}
              onPressedChange={() => setKey(s)}
              className="tap h-7 min-w-0 rounded-full px-3 text-caption text-secondary data-[state=on]:border-accent data-[state=on]:bg-accent data-[state=on]:text-on-accent"
            >
              {s}
            </Toggle>
          ))}
        </div>
        <Field label="Value" hint={replaces ? `This replaces the saved value for “${key.trim()}”.` : 'The AI uses these details when chatting with this customer.'}>
          <input className="input" placeholder="e.g. 12" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="tertiary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!key.trim() || !value.trim()}>
            Save detail
          </Button>
        </div>
      </form>
    </Modal>
  );
}
