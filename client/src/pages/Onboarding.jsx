import { useEffect, useMemo, useRef, useState } from 'react';
import { businessStore, useApi } from '../lib/api';
import { money } from '../lib/hooks';
import { Button, Field } from '../components/ui';
import { ChannelLogo } from '../components/ChannelBadge';
import { ArrowLeft, ArrowRight, Check, CircleCheck, Plus, Sparkles, X } from '@/lib/icons';
import { ConnectMeta, ConnectWhatsApp } from './settings/connect';
import { cn } from '@/lib/utils';

/*
 * First-run setup for a new business, in four short steps:
 *   1. Your business   → creates the business (POST /businesses)
 *   2. Teach your agent → products (POST /products), tone + instructions (PATCH /business)
 *   3. Try it          → a chat where the owner plays the customer
 *   4. Connect         → WhatsApp / Instagram, using the same windows as Settings (skippable)
 * A live chat preview sits beside the form. Progress is kept in localStorage so a refresh
 * doesn't lose anything.
 *
 * The chat preview is a scripted stand-in built from what the owner typed, not the real AI:
 * the server has no endpoint that returns an agent reply synchronously.
 */

const DRAFT_KEY = 'closer.onboarding';
const STEPS = ['Your business', 'Teach your agent', 'Try it', 'Connect'];
const MAX_PRODUCTS = 5;

const CATEGORIES = [
  'Fashion & clothing',
  'Beauty & skincare',
  'Food & drinks',
  'Electronics & gadgets',
  'Home & living',
  'Something else',
];

const CURRENCIES = [
  { value: 'NGN', label: '₦ Naira' },
  { value: 'GHS', label: 'GH₵ Cedi' },
  { value: 'KES', label: 'KSh Shilling' },
  { value: 'ZAR', label: 'R Rand' },
  { value: 'USD', label: '$ Dollar' },
];
const CURRENCY_BY_TZ = {
  'Africa/Lagos': 'NGN',
  'Africa/Accra': 'GHS',
  'Africa/Nairobi': 'KES',
  'Africa/Johannesburg': 'ZAR',
};

// Values match the server's agent.tone enum.
const TONES = [
  { value: 'warm', label: 'Warm' },
  { value: 'formal', label: 'Professional' },
  { value: 'playful', label: 'Playful' },
  { value: 'pidgin', label: 'Pidgin' },
];

const timezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'Africa/Lagos';
  }
};

const emptyProduct = () => ({ key: Math.random().toString(36).slice(2), name: '', price: '', stock: '' });

function freshDraft() {
  return {
    step: 0,
    bizId: '',
    name: '',
    category: '',
    currency: CURRENCY_BY_TZ[timezone()] || 'NGN',
    products: [emptyProduct()],
    removedIds: [],
    delivery: '',
    payment: '',
    returns: '',
    tone: 'warm',
  };
}

function loadDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY));
    if (saved && typeof saved === 'object') return { ...freshDraft(), ...saved };
  } catch {
    /* ignore */
  }
  return freshDraft();
}

const filledProducts = (products) => products.filter((p) => p.name.trim() && p.price !== '' && Number(p.price) >= 0);

/** The agent's instructions, written from what the owner filled in. */
function buildInstructions(d) {
  return [
    d.category && d.category !== 'Something else' && `We sell: ${d.category.toLowerCase()}.`,
    d.delivery.trim() && `Delivery: ${d.delivery.trim()}`,
    d.payment.trim() && `Payment: ${d.payment.trim()}`,
    d.returns.trim() && `Returns: ${d.returns.trim()}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/* ── Scripted preview replies ─────────────────────────────────────── */

const TONE_LINES = {
  warm: {
    hi: (biz) => `Hi there! 😊 Welcome to ${biz}. How can I help you today?`,
    price: (p, price) => `The ${p} is ${price}. Would you like me to reserve one for you?`,
    soldOut: (p) => `Sorry, the ${p} is sold out right now. I can let you know as soon as it's back!`,
    list: (items) => `Here's what we have right now:\n${items}\nWhich one catches your eye?`,
    yes: 'Yes, of course!',
    handoff: 'Good question! Let me get someone from the team to help you with that.',
  },
  formal: {
    hi: (biz) => `Good day, and thank you for contacting ${biz}. How may I assist you?`,
    price: (p, price) => `The ${p} costs ${price}. Shall I prepare an order for you?`,
    soldOut: (p) => `Unfortunately, the ${p} is currently out of stock. I can notify you when it is available.`,
    list: (items) => `These are our current products:\n${items}\nPlease let me know which interests you.`,
    yes: 'Certainly.',
    handoff: 'Thank you for your question. A member of our team will follow up with you shortly.',
  },
  playful: {
    hi: (biz) => `Heyy! 👋 Welcome to ${biz}! What are we shopping for today?`,
    price: (p, price) => `Ooh, great pick! The ${p} is ${price}. Want me to grab one for you? 🛍️`,
    soldOut: (p) => `Aww, the ${p} flew off the shelves 😅 Want a shout when it's back?`,
    list: (items) => `Here's the good stuff ✨\n${items}\nWhat's calling your name?`,
    yes: 'Yes yes! 🙌',
    handoff: 'Ooh, let me grab someone from the team for that one! 🙏',
  },
  pidgin: {
    hi: (biz) => `How far! Welcome to ${biz}. Wetin you dey find today?`,
    price: (p, price) => `${p} na ${price}. You wan make I keep one for you?`,
    soldOut: (p) => `Ah, ${p} don finish for now o. I go tell you once e land again.`,
    list: (items) => `See wetin we get:\n${items}\nWhich one you like?`,
    yes: 'Yes o!',
    handoff: 'Make I call person for the team wey go help you with this one.',
  },
};

/** A believable reply from what the owner has told us. Keeps the preview honest: it only uses their own details. */
function agentReply(text, d) {
  const t = TONE_LINES[d.tone] || TONE_LINES.warm;
  const biz = d.name.trim() || 'your store';
  const lower = text.toLowerCase();
  const products = filledProducts(d.products);
  const price = (p) => money(Number(p.price), d.currency);

  const words = (s) =>
    s
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3);
  const product = products.find(
    (p) => lower.includes(p.name.toLowerCase()) || words(p.name).some((w) => lower.includes(w))
  );
  if (product)
    return product.stock !== '' && Number(product.stock) === 0
      ? t.soldOut(product.name)
      : t.price(product.name, price(product));

  if (/deliver|delivery|ship|send it|location|area/.test(lower))
    return d.delivery.trim() ? `${t.yes} ${d.delivery.trim()}` : t.handoff;
  if (/pay|payment|transfer|account|card/.test(lower))
    return d.payment.trim() ? `${t.yes} ${d.payment.trim()}` : t.handoff;
  if (/return|refund|exchange/.test(lower)) return d.returns.trim() || t.handoff;
  if (/how much|price|cost|what do you (sell|have)|available|catalog|menu/.test(lower) && products.length) {
    return t.list(products.map((p) => `• ${p.name}: ${price(p)}`).join('\n'));
  }
  if (/^(hi|hello|hey|good (morning|afternoon|evening)|how far)/.test(lower.trim())) return t.hi(biz);
  return t.handoff;
}

/* ── Small pieces ─────────────────────────────────────────────────── */

/** Single-choice chips (a radio group that looks like pills). */
function Chips({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'tap focus-ring inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-meta font-medium transition-colors',
              on
                ? 'border-accent bg-accent-subtle text-primary'
                : 'border-border bg-surface text-secondary hover:border-border-strong hover:text-primary'
            )}
          >
            {on && <Check size={14} aria-hidden="true" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Progress({ step }) {
  return (
    <ol aria-label="Setup progress" className="flex items-center gap-2">
      {STEPS.map((s, i) => (
        <li key={s} aria-current={i === step ? 'step' : undefined} className="flex items-center gap-2">
          <span
            className={cn(
              'h-1.5 rounded-full transition-all duration-(--dur-fast)',
              i === step ? 'w-8 bg-accent' : i < step ? 'w-4 bg-accent/60' : 'w-4 bg-border-strong'
            )}
          />
          <span className="sr-only">
            {s}
            {i < step ? ' (done)' : i === step ? ' (current)' : ''}
          </span>
        </li>
      ))}
      <li aria-hidden="true" className="ml-1 text-caption font-medium text-tertiary">
        Step {step + 1} of {STEPS.length}
      </li>
    </ol>
  );
}

function SectionLabel({ children, hint }) {
  return (
    <div className="mb-3">
      <h2 className="text-body font-semibold text-primary">{children}</h2>
      {hint && <p className="mt-0.5 text-meta text-tertiary">{hint}</p>}
    </div>
  );
}

/* ── Chat preview ─────────────────────────────────────────────────── */

function Bubble({ from, children }) {
  const me = from === 'customer';
  return (
    <div className={cn('flex animate-fade-in', me ? 'justify-end' : 'justify-start')}>
      <p
        className={cn(
          'max-w-[85%] rounded-2xl px-3.5 py-2 text-meta whitespace-pre-line shadow-xs',
          me ? 'rounded-br-md bg-accent text-on-accent' : 'rounded-bl-md border border-border bg-surface text-primary'
        )}
      >
        {children}
      </p>
    </div>
  );
}

function Typing() {
  return (
    <div className="flex justify-start" role="status" aria-label="Agent is typing">
      <span className="flex gap-1 rounded-2xl rounded-bl-md border border-border bg-surface px-3.5 py-3 shadow-xs">
        {[0, 1, 2].map((i) => (
          <span key={i} className="typing-dot size-1.5 rounded-full bg-tertiary" />
        ))}
      </span>
    </div>
  );
}

/**
 * Phone-style chat. Before step 3 it plays a sample exchange from the draft; from step 3 on,
 * the owner types as a customer.
 */
function ChatPreview({ draft, interactive, chat, typing, onSend, agentName }) {
  const [text, setText] = useState('');
  const endRef = useRef(null);
  const biz = draft.name.trim() || 'Your business';
  const first = filledProducts(draft.products)[0];

  const sample = useMemo(() => {
    const q = first ? `Hi, how much is the ${first.name}?` : 'Hello';
    return [
      { from: 'customer', text: q },
      { from: 'agent', text: agentReply(q, draft) },
      ...(draft.delivery.trim()
        ? [
            { from: 'customer', text: 'Do you deliver?' },
            { from: 'agent', text: agentReply('Do you deliver?', draft) },
          ]
        : []),
    ];
  }, [draft, first]);

  const messages = interactive ? chat : sample;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages.length, typing]);

  const submit = (e) => {
    e.preventDefault();
    if (!text.trim() || typing) return;
    onSend(text.trim());
    setText('');
  };

  return (
    <div className="flex h-[min(560px,70dvh)] w-full max-w-sm flex-col overflow-hidden rounded-[28px] border border-border bg-surface shadow-lg">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-meta font-semibold text-on-accent"
        >
          {biz[0].toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-body font-semibold text-primary">{biz}</p>
          <p className="text-caption text-tertiary">{agentName} · replies instantly</p>
        </div>
      </header>
      <div className="bg-dots min-h-0 flex-1 space-y-2 overflow-y-auto bg-bg px-3 py-4" aria-live="polite">
        {messages.map((m, i) => (
          <Bubble key={i} from={m.from}>
            {m.text}
          </Bubble>
        ))}
        {typing && <Typing />}
        <div ref={endRef} />
      </div>
      {interactive ? (
        <form onSubmit={submit} className="flex items-center gap-2 border-t border-border p-2.5">
          <label htmlFor="preview-message" className="sr-only">
            Message as a customer
          </label>
          <input
            id="preview-message"
            className="input h-10 flex-1 rounded-full"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type as a customer…"
            autoComplete="off"
          />
          <Button
            type="submit"
            variant="primary"
            disabled={!text.trim() || typing}
            className="size-10 rounded-full px-0"
            aria-label="Send"
          >
            <ArrowRight size={16} aria-hidden="true" />
          </Button>
        </form>
      ) : (
        <p className="border-t border-border px-4 py-3 text-center text-caption text-tertiary">
          Updates as you fill in your details
        </p>
      )}
    </div>
  );
}

/* ── Main ─────────────────────────────────────────────────────────── */

export default function Onboarding({ onCreated }) {
  const api = useApi();
  const [draft, setDraft] = useState(loadDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [business, setBusiness] = useState(null);
  const [connect, setConnect] = useState(null);
  const [chat, setChat] = useState([]);
  const [typing, setTyping] = useState(false);
  const headingRef = useRef(null);
  const first = useRef(true);

  const { step } = draft;
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const agentName = business?.agent?.displayName || 'Ada';

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* ignore */
    }
  }, [draft]);

  // Move focus to the new step's heading (not on first load, where the name field takes it).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    headingRef.current?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  // Once the business exists, load it: the agent's name and channel status come from here.
  useEffect(() => {
    if (draft.bizId && step >= 1)
      api('/business')
        .then(setBusiness)
        .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.bizId, step >= 1]);

  // Start the "Try it" chat with a greeting.
  useEffect(() => {
    if (step >= 2 && !chat.length) setChat([{ from: 'agent', text: agentReply('hi', draft) }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const go = (n) => {
    setError('');
    set({ step: n });
  };

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  /* Step 1: create (or rename) the business. */
  const saveBusiness = (e) => {
    e.preventDefault();
    run(async () => {
      const name = draft.name.trim();
      if (draft.bizId) {
        setBusiness(await api('/business', { method: 'PATCH', body: { name, currency: draft.currency } }));
      } else {
        const b = await api('/businesses', {
          method: 'POST',
          body: { name, currency: draft.currency, timezone: timezone() },
        });
        businessStore.set(b._id);
        set({ bizId: b._id });
      }
      go(1);
    });
  };

  /* Step 2: products, tone and instructions. */
  const saveAgent = (e) => {
    e.preventDefault();
    run(async () => {
      const saved = await Promise.all(
        filledProducts(draft.products).map(async (p) => {
          const body = {
            name: p.name.trim(),
            price: Number(p.price),
            stock: p.stock === '' ? null : Number(p.stock),
            active: true,
          };
          const r = p._id
            ? await api(`/products/${p._id}`, { method: 'PATCH', body })
            : await api('/products', { method: 'POST', body });
          return { key: p.key, _id: r._id };
        })
      );
      await Promise.all(
        draft.removedIds.map((id) => api(`/products/${id}`, { method: 'PATCH', body: { active: false } }))
      );
      const ids = Object.fromEntries(saved.map((s) => [s.key, s._id]));
      setBusiness(
        await api('/business', {
          method: 'PATCH',
          body: { agent: { tone: draft.tone, instructions: buildInstructions(draft) } },
        })
      );
      setDraft((d) => ({
        ...d,
        removedIds: [],
        products: d.products.map((p) => (ids[p.key] ? { ...p, _id: ids[p.key] } : p)),
        step: 2,
      }));
    });
  };

  const finish = () => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    onCreated();
  };

  const send = (text) => {
    setChat((c) => [...c, { from: 'customer', text }]);
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      setChat((c) => [...c, { from: 'agent', text: agentReply(text, draft) }]);
    }, 900);
  };

  const updateProduct = (key, patch) =>
    set({ products: draft.products.map((p) => (p.key === key ? { ...p, ...patch } : p)) });
  const removeProduct = (p) => {
    const rest = draft.products.filter((x) => x.key !== p.key);
    set({
      products: rest.length ? rest : [emptyProduct()],
      removedIds: p._id ? [...draft.removedIds, p._id] : draft.removedIds,
    });
  };

  const products = filledProducts(draft.products);
  const suggestions = [
    products[0] ? `How much is the ${products[0].name}?` : 'What do you sell?',
    'Do you deliver to my area?',
    'How do I pay?',
    'Can I return it?',
  ];
  const connected = (ch) => Boolean(business?.channels?.[ch]?.enabled);
  const anyConnected = connected('whatsapp') || connected('instagram');

  const heading = (title, sub) => (
    <header className="mb-8">
      <h1 ref={headingRef} tabIndex={-1} className="text-heading font-bold tracking-tight outline-none">
        {title}
      </h1>
      <p className="mt-1.5 text-body text-secondary">{sub}</p>
    </header>
  );

  const errorLine = error && (
    <p role="alert" className="mt-4 text-meta text-danger-text">
      {error}
    </p>
  );

  return (
    <div className="grid min-h-full bg-bg lg:h-full lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* ── Left: the form ── */}
      <main className="flex min-h-0 flex-col lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-4 px-6 pt-6 sm:px-10">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid size-8 place-items-center rounded-lg bg-accent text-meta font-semibold text-on-accent"
            >
              C
            </span>
            <span className="text-body font-semibold text-primary">Closer</span>
          </div>
          <Progress step={step} />
        </div>

        <div className="mx-auto w-full max-w-lg flex-1 px-6 py-10 sm:px-10 lg:py-14">
          {step === 0 && (
            <form onSubmit={saveBusiness}>
              {heading(
                'Tell us about your business',
                'Your AI agent will chat with customers and close sales on its behalf.'
              )}
              <div className="space-y-7">
                <Field label="Business name" hint="This is the name customers will see.">
                  <input
                    autoFocus
                    className="input"
                    value={draft.name}
                    onChange={(e) => set({ name: e.target.value })}
                    placeholder="e.g. Ada's Bags"
                    required
                    maxLength={80}
                  />
                </Field>
                <div>
                  <SectionLabel>What do you sell?</SectionLabel>
                  <Chips
                    label="What do you sell?"
                    options={CATEGORIES.map((c) => ({ value: c, label: c }))}
                    value={draft.category}
                    onChange={(category) => set({ category })}
                  />
                </div>
                <div>
                  <SectionLabel>Currency</SectionLabel>
                  <Chips
                    label="Currency"
                    options={CURRENCIES}
                    value={draft.currency}
                    onChange={(currency) => set({ currency })}
                  />
                </div>
              </div>
              {errorLine}
              <div className="mt-10 flex justify-end">
                <Button type="submit" variant="primary" size="lg" loading={busy} disabled={!draft.name.trim()}>
                  Continue <ArrowRight size={16} aria-hidden="true" />
                </Button>
              </div>
            </form>
          )}

          {step === 1 && (
            <form onSubmit={saveAgent}>
              {heading(
                'Teach your agent',
                `A few details so ${agentName} can answer customers correctly. You can change all of this later.`
              )}

              <section aria-labelledby="ob-products">
                <SectionLabel hint="Add up to 5 of your best sellers. You can add the rest later from Products.">
                  <span id="ob-products">Your products</span>
                </SectionLabel>
                <div className="space-y-2">
                  <div
                    aria-hidden="true"
                    className="grid grid-cols-[minmax(0,1fr)_7rem_5rem_2.25rem] gap-2 px-1 text-caption font-medium text-tertiary"
                  >
                    <span>Name</span>
                    <span>Price ({draft.currency})</span>
                    <span>In stock</span>
                  </div>
                  {draft.products.map((p, i) => (
                    <div key={p.key} className="grid grid-cols-[minmax(0,1fr)_7rem_5rem_2.25rem] items-center gap-2">
                      <input
                        className="input"
                        aria-label={`Product ${i + 1} name`}
                        value={p.name}
                        onChange={(e) => updateProduct(p.key, { name: e.target.value })}
                        placeholder={i === 0 ? 'e.g. Black leather tote' : 'Product name'}
                      />
                      <input
                        className="input"
                        aria-label={`Product ${i + 1} price`}
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={p.price}
                        onChange={(e) => updateProduct(p.key, { price: e.target.value })}
                        placeholder="25000"
                      />
                      <input
                        className="input"
                        aria-label={`Product ${i + 1} stock (optional)`}
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={p.stock}
                        onChange={(e) => updateProduct(p.key, { stock: e.target.value })}
                        placeholder="—"
                      />
                      <button
                        type="button"
                        onClick={() => removeProduct(p)}
                        aria-label={`Remove product ${i + 1}`}
                        className="tap focus-ring grid size-9 place-items-center rounded-md text-icon transition-colors hover:bg-surface-active hover:text-primary"
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {draft.products.length < MAX_PRODUCTS && (
                    <Button
                      variant="tertiary"
                      size="sm"
                      icon={Plus}
                      onClick={() => set({ products: [...draft.products, emptyProduct()] })}
                    >
                      Add another product
                    </Button>
                  )}
                </div>
              </section>

              <section aria-labelledby="ob-selling" className="mt-9 space-y-5">
                <SectionLabel hint="Write it the way you'd explain it to a new staff member.">
                  <span id="ob-selling">How you sell</span>
                </SectionLabel>
                <Field label="Delivery">
                  <textarea
                    className="input resize-none"
                    rows={2}
                    value={draft.delivery}
                    onChange={(e) => set({ delivery: e.target.value })}
                    placeholder="e.g. Lagos ₦3,000 (1–2 days). Other states ₦5,000 (3–5 days)."
                  />
                </Field>
                <Field label="Payment">
                  <textarea
                    className="input resize-none"
                    rows={2}
                    value={draft.payment}
                    onChange={(e) => set({ payment: e.target.value })}
                    placeholder="e.g. Bank transfer to GTBank, or pay by card with a payment link."
                  />
                </Field>
                <Field label="Returns">
                  <textarea
                    className="input resize-none"
                    rows={2}
                    value={draft.returns}
                    onChange={(e) => set({ returns: e.target.value })}
                    placeholder="e.g. Exchanges within 7 days. No refunds on sale items."
                  />
                </Field>
              </section>

              <section aria-labelledby="ob-tone" className="mt-9">
                <SectionLabel hint="See how it sounds in the preview.">
                  <span id="ob-tone">Tone of voice</span>
                </SectionLabel>
                <Chips label="Tone of voice" options={TONES} value={draft.tone} onChange={(tone) => set({ tone })} />
              </section>

              {errorLine}
              <div className="mt-10 flex items-center justify-between gap-3">
                <Button variant="tertiary" onClick={() => go(0)}>
                  <ArrowLeft size={16} aria-hidden="true" /> Back
                </Button>
                <div className="flex items-center gap-2">
                  <Button variant="tertiary" onClick={() => go(2)} disabled={busy}>
                    Skip for now
                  </Button>
                  <Button type="submit" variant="primary" size="lg" loading={busy}>
                    Continue <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </form>
          )}

          {step === 2 && (
            <div>
              {heading(
                `Try ${agentName} out`,
                'Pretend to be a customer and send a message. Try one of these, or ask something of your own.'
              )}
              <div className="flex flex-wrap gap-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={typing}
                    onClick={() => send(s)}
                    className="tap focus-ring inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-meta text-secondary transition-colors hover:border-border-strong hover:text-primary disabled:opacity-50"
                  >
                    <Sparkles size={14} aria-hidden="true" className="text-accent-text" />
                    {s}
                  </button>
                ))}
              </div>
              <div className="mt-6 rounded-card border border-border bg-surface-sunken p-4 text-meta text-secondary">
                This preview uses only the details you gave in the last step. Once you're live, {agentName} writes every
                reply with AI, so the wording will be more natural. Anything it can't answer is passed to you in the
                inbox.
              </div>
              <div className="mt-10 flex items-center justify-between gap-3">
                <Button variant="tertiary" onClick={() => go(1)}>
                  <ArrowLeft size={16} aria-hidden="true" /> Edit details
                </Button>
                <Button variant="primary" size="lg" onClick={() => go(3)}>
                  Looks good <ArrowRight size={16} aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              {heading(
                'Connect your channels',
                `${agentName} will answer customers who message you here. You can do this now or later from Settings.`
              )}
              <div className="space-y-3">
                {[
                  {
                    ch: 'whatsapp',
                    name: 'WhatsApp Business',
                    hint: 'Log in with Facebook and verify your business number.',
                  },
                  {
                    ch: 'instagram',
                    name: 'Instagram',
                    hint: 'Needs a professional account linked to a Facebook Page.',
                  },
                ].map(({ ch, name, hint }) => (
                  <div
                    key={ch}
                    className="flex items-center gap-4 rounded-card border border-border bg-surface p-4 shadow-xs"
                  >
                    <ChannelLogo channel={ch} size={36} tile />
                    <div className="min-w-0 flex-1">
                      <p className="text-body font-semibold text-primary">{name}</p>
                      <p className="text-meta text-tertiary">{connected(ch) ? 'Connected' : hint}</p>
                    </div>
                    {connected(ch) ? (
                      <span className="inline-flex items-center gap-1.5 text-meta font-medium text-success-text">
                        <CircleCheck size={16} aria-hidden="true" /> Connected
                      </span>
                    ) : (
                      <Button onClick={() => setConnect(ch)} disabled={!business}>
                        Connect
                      </Button>
                    )}
                  </div>
                ))}
              </div>
              <p className="mt-4 text-meta text-tertiary">
                Closer only reads and sends messages for the accounts you choose. It never posts for you, and you can
                disconnect at any time.
              </p>
              <div className="mt-10 flex items-center justify-between gap-3">
                <Button variant="tertiary" onClick={() => go(2)}>
                  <ArrowLeft size={16} aria-hidden="true" /> Back
                </Button>
                {anyConnected ? (
                  <Button variant="primary" size="lg" onClick={finish}>
                    Go to my inbox <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                ) : (
                  <Button variant="secondary" size="lg" onClick={finish}>
                    Skip for now
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ── Right: live preview (below the form on small screens) ── */}
      <aside
        aria-label="Chat preview"
        className="grid place-items-center border-t border-border bg-surface-sunken px-6 py-10 lg:border-t-0 lg:border-l"
      >
        <div className="flex w-full flex-col items-center gap-4">
          <p className="text-caption font-semibold tracking-wide text-tertiary uppercase">
            {step >= 2 ? 'Chat as a customer' : 'Live preview'}
          </p>
          <ChatPreview
            draft={draft}
            interactive={step >= 2}
            chat={chat}
            typing={typing}
            onSend={send}
            agentName={agentName}
          />
        </div>
      </aside>

      {connect === 'whatsapp' && business && (
        <ConnectWhatsApp
          business={business}
          agentName={agentName}
          onClose={() => setConnect(null)}
          onChange={setBusiness}
        />
      )}
      {connect === 'instagram' && business && (
        <ConnectMeta
          business={business}
          agentName={agentName}
          focus="instagram"
          onClose={() => setConnect(null)}
          onChange={setBusiness}
        />
      )}
    </div>
  );
}
