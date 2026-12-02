import { cloneElement, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CircleNotch, X } from '@phosphor-icons/react';
import ChannelBadge from './ChannelBadge';

/* ════════════════════════════════════════════════════════════════════
   Shared UI primitives. Token-only styling (see styles/tokens.css).
   ════════════════════════════════════════════════════════════════════ */

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keeps keyboard focus inside `ref` while mounted and restores it afterwards.
 * Respects an element that already took focus (e.g. an input with autoFocus).
 */
function useFocusTrap(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const previous = document.activeElement;
    if (!el.contains(document.activeElement)) (el.querySelector(FOCUSABLE) || el).focus();

    const onKey = (e) => {
      if (e.key !== 'Tab') return;
      const nodes = [...el.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!nodes.length) return e.preventDefault();
      const first = nodes[0];
      const last = nodes.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    el.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('keydown', onKey);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [ref]);
}

function useEscape(onClose) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && latest.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/* ── Spinner & Button ─────────────────────────────────────────────── */

/** Only for in-button loading. Content loading uses <Skeleton>. */
export function Spinner({ size = 16, className = '' }) {
  return <CircleNotch size={size} weight="bold" className={`animate-spin ${className}`} aria-hidden="true" />;
}

const BTN_SIZE = { sm: 'btn-sm', md: '', lg: 'btn-lg' };
const BTN_ICON = { sm: 14, md: 16, lg: 18 };

/**
 * variant: primary | secondary | tertiary | danger
 * size:    sm (32) | md (36) | lg (44)
 * loading: shows a spinner, disables the button and sets aria-busy
 */
export function Button({ variant = 'secondary', size = 'md', loading = false, icon: Icon, children, className = '', disabled, ...rest }) {
  return (
    <button type="button" {...rest} disabled={disabled || loading} aria-busy={loading || undefined} className={`btn-${variant} ${BTN_SIZE[size]} ${className}`}>
      {loading ? <Spinner size={BTN_ICON[size]} /> : Icon && <Icon size={BTN_ICON[size]} aria-hidden="true" />}
      {children}
    </button>
  );
}

/* ── Field ────────────────────────────────────────────────────────── */

/**
 * Label + control + helper text / inline error. The single child (input, select,
 * textarea) gets id, aria-invalid and aria-describedby wired up automatically.
 */
export function Field({ label, hint, error, children, className = '' }) {
  const id = useId();
  const descId = `${id}-desc`;
  const control = cloneElement(children, {
    id: children.props.id || id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': hint || error ? descId : undefined,
  });
  return (
    <div className={className}>
      {label && (
        <label className="label" htmlFor={children.props.id || id}>
          {label}
        </label>
      )}
      {control}
      {(error || hint) && (
        <p id={descId} className={`mt-2 text-meta ${error ? 'text-danger-text' : 'text-tertiary'}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

/* ── Switch ───────────────────────────────────────────────────────── */

/** Accessible on/off switch. Pair with a visible label via `label` or aria-labelledby. */
export function Switch({ checked, onChange, label, description, disabled }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-6">
      {(label || description) && (
        <div className="min-w-0">
          {label && (
            <label htmlFor={id} className="block text-body font-medium text-primary">
              {label}
            </label>
          )}
          {description && <p className="mt-1 text-meta text-secondary">{description}</p>}
        </div>
      )}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`tap focus-ring inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-(--dur-fast) disabled:cursor-not-allowed disabled:opacity-50 ${checked ? 'bg-accent' : 'bg-border-strong'}`}
      >
        <span className={`h-4 w-4 rounded-full bg-surface shadow-xs transition-transform duration-(--dur-base) ease-out ${checked ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
      </button>
    </div>
  );
}

/* ── Segmented control ────────────────────────────────────────────── */

/** Compact single-choice control: options = [{ value, label, icon }]. */
export function Segmented({ value, onChange, options, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-9 items-center gap-1 rounded-control bg-surface-active p-1">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`focus-ring inline-flex h-7 items-center gap-2 rounded-chip px-3 text-meta font-medium transition-colors duration-(--dur-fast) ${
              on ? 'bg-surface text-primary shadow-xs' : 'text-secondary hover:text-primary'
            }`}
          >
            {o.icon && <o.icon size={14} weight={on ? 'fill' : 'regular'} aria-hidden="true" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ── Page header ──────────────────────────────────────────────────── */

/**
 * The header every back-office page uses: optional breadcrumbs, title, one-line
 * description, and actions on the right. Focuses the title on navigation.
 */
export function PageHeader({ title, description, actions, breadcrumbs, headingRef }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
      <div className="min-w-0">
        {breadcrumbs && (
          <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-2 text-meta text-tertiary">
            {breadcrumbs.map((b, i) => (
              <span key={b.label} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden="true">/</span>}
                {b.to ? (
                  <Link to={b.to} className="focus-ring rounded-chip hover:text-primary">
                    {b.label}
                  </Link>
                ) : (
                  <span aria-current="page">{b.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <h1 ref={headingRef} tabIndex={-1} className="text-heading font-semibold outline-none">
          {title}
        </h1>
        {description && <p className="mt-1 max-w-2xl text-body text-secondary">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/* ── Avatar ───────────────────────────────────────────────────────── */

// Neutral on purpose: avatars identify people, they shouldn't compete with real signals.
const AVATAR_TONES = ['bg-surface-active text-secondary'];
const AVATAR_SIZES = {
  sm: ['h-8 w-8 text-caption', 'xs'],
  md: ['h-10 w-10 text-meta', 'xs'],
  lg: ['h-14 w-14 text-title', 'sm'],
};

export function initials(name = '') {
  const clean = name.replace(/[^\p{L}\p{N}\s._]/gu, '').trim();
  if (!clean) return '?';
  const parts = clean.split(/[\s._]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts.at(-1)[0] : parts[0]?.[1] || '')).toUpperCase();
}

function toneFor(seed = '') {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

/** Initials avatar with an optional channel badge in the corner. */
export function Avatar({ name, seed, channel, size = 'md' }) {
  const [cls, badge] = AVATAR_SIZES[size] || AVATAR_SIZES.md;
  return (
    <span className="relative inline-flex shrink-0" aria-hidden="true">
      <span className={`grid ${cls} place-items-center rounded-full font-semibold ${toneFor(seed || name)}`}>{initials(name)}</span>
      {channel && (
        <span className="absolute -bottom-1 -right-1">
          <ChannelBadge channel={channel} size={badge} ring />
        </span>
      )}
    </span>
  );
}

/* ── Empty state & skeleton ───────────────────────────────────────── */

/**
 * Empty / no-results / all-done states: icon, short headline, one helpful line, one action.
 *   tone  'neutral' | 'good' (accent tint, for "all caught up")
 *   size  'lg' (full area) | 'sm' (inline spots)
 */
export function EmptyState({ icon: Icon, title, hint, action, secondary, tone = 'neutral', size = 'lg', className = '' }) {
  const lg = size === 'lg';
  const toneCls = tone === 'good' ? 'bg-accent-subtle text-accent' : 'bg-surface-active text-icon';
  return (
    <div className={`flex animate-fade-in flex-col items-center justify-center text-center ${lg ? 'px-6 py-16' : 'px-4 py-6'} ${className}`}>
      {Icon &&
        (lg ? (
          <div className={`mb-4 grid h-12 w-12 place-items-center rounded-control ${toneCls}`}>
            <Icon size={24} weight="duotone" aria-hidden="true" />
          </div>
        ) : (
          <Icon size={20} weight="duotone" aria-hidden="true" className={`mb-2 ${tone === 'good' ? 'text-accent' : 'text-icon'}`} />
        ))}
      <h2 className={`font-semibold text-primary ${lg ? 'text-body-lg' : 'text-body'}`}>{title}</h2>
      {hint && <p className={`mt-1 max-w-xs ${lg ? 'text-body text-secondary' : 'text-meta text-tertiary'}`}>{hint}</p>}
      {(action || secondary) && (
        <div className={`flex flex-wrap items-center justify-center gap-2 ${lg ? 'mt-6' : 'mt-4'}`}>
          {action}
          {secondary}
        </div>
      )}
    </div>
  );
}

export function Skeleton({ className = '' }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

/* ── Menu ─────────────────────────────────────────────────────────── */

/**
 * Dropdown menu with full keyboard support (↑ ↓ Home End to move, Enter to choose,
 * Esc / Tab to close; focus returns to the trigger).
 *   trigger  (props) => element — spread props onto a <button>
 *   items    [{ label, icon, leading, onClick, danger, hidden, checked } | { heading }]
 *            checked = true/false shows a ✓ column (undefined = no column)
 */
export function Menu({ trigger, items, align = 'right', side = 'bottom', className = '' }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const list = useRef(null);
  const menuId = useId();

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) wrap.current?.querySelector('[aria-haspopup]')?.focus();
  };

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector('[role^="menuitem"]')?.focus();
    const onDown = (e) => !wrap.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const onKeyDown = (e) => {
    const nodes = [...list.current.querySelectorAll('[role^="menuitem"]')];
    const i = nodes.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') nodes[(i + 1) % nodes.length]?.focus();
    else if (e.key === 'ArrowUp') nodes[(i - 1 + nodes.length) % nodes.length]?.focus();
    else if (e.key === 'Home') nodes[0]?.focus();
    else if (e.key === 'End') nodes.at(-1)?.focus();
    else if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') return close(false);
    else return;
    e.preventDefault();
  };

  const visible = items.filter((i) => !i.hidden);
  return (
    <div ref={wrap} className={`relative ${className}`}>
      {trigger({ onClick: () => setOpen((o) => !o), 'aria-expanded': open, 'aria-haspopup': 'menu', 'aria-controls': open ? menuId : undefined })}
      {open && (
        <div
          ref={list}
          id={menuId}
          role="menu"
          onKeyDown={onKeyDown}
          className={`absolute z-40 min-w-48 animate-pop-in ${side === 'top' ? 'bottom-full mb-2' : 'top-full mt-1'} rounded-control border border-border bg-surface-raised p-1 shadow-md ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {visible.map((item, i) =>
            item.heading ? (
              <div key={`h-${item.heading}`} role="presentation" className={`px-3 pb-1 text-caption font-medium text-tertiary ${i ? 'mt-1 border-t border-border-subtle pt-2' : 'pt-1'}`}>
                {item.heading}
              </div>
            ) : (
              <button
                key={item.label}
                type="button"
                role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={item.checked}
                tabIndex={-1}
                onClick={() => {
                  close();
                  item.onClick();
                }}
                className={`tap flex h-8 w-full items-center gap-2 rounded-chip px-3 text-left text-body outline-none transition-colors duration-(--dur-fast) ${
                  item.danger ? 'text-danger-text hover:bg-danger-subtle focus-visible:bg-danger-subtle' : 'text-primary hover:bg-surface-hover focus-visible:bg-surface-hover'
                }`}
              >
                {item.leading}
                {item.icon && <item.icon size={16} aria-hidden="true" className={item.danger ? '' : 'text-icon'} />}
                <span className="flex-1">{item.label}</span>
                {item.checked !== undefined && <Check size={14} weight="bold" aria-hidden="true" className={`text-accent ${item.checked ? '' : 'invisible'}`} />}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}

/* ── Modal & Drawer ───────────────────────────────────────────────── */

function CloseButton({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="icon-btn -mr-2" aria-label="Close">
      <X size={18} />
    </button>
  );
}

/** Centered dialog. Traps focus, closes on Esc or backdrop click, restores focus on close. */
export function Modal({ title, onClose, children, footer, width = 'max-w-md' }) {
  const panel = useRef(null);
  const titleId = useId();
  useFocusTrap(panel);
  useEscape(onClose);
  return (
    <div className="fixed inset-0 z-50 grid animate-fade-in place-items-center bg-overlay p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`w-full ${width} animate-pop-in overflow-hidden rounded-card border border-border bg-surface-raised shadow-lg outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-14 items-center justify-between gap-4 border-b border-border px-5">
          <h2 id={titleId} className="truncate text-body-lg font-semibold">
            {title}
          </h2>
          <CloseButton onClick={onClose} />
        </div>
        <div className="p-5">{children}</div>
        {footer && <div className="flex items-center justify-between gap-2 border-t border-border bg-surface-sunken px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}

/** Slide-over panel from the right edge. Same behaviour as Modal. */
export function Drawer({ title, onClose, children, width = 'w-[min(360px,100vw)]' }) {
  const panel = useRef(null);
  const titleId = useId();
  useFocusTrap(panel);
  useEscape(onClose);
  return (
    <div className="fixed inset-0 z-50 animate-fade-in bg-overlay backdrop-blur-sm" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`absolute inset-y-0 right-0 flex ${width} animate-slide-in flex-col border-l border-border bg-surface-raised shadow-lg outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border px-4">
          <h2 id={titleId} className="truncate text-body font-semibold">
            {title}
          </h2>
          <CloseButton onClick={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
