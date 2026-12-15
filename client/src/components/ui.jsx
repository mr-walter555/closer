import { cloneElement, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Loader2, X } from '@/lib/icons';
import ChannelBadge from './ChannelBadge';
import { cn } from '@/lib/utils';
import { Button as ShadButton } from '@/components/shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/shadcn/dialog';
import { Sheet, SheetClose, SheetContent, SheetTitle } from '@/components/shadcn/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/shadcn/dropdown-menu';
import { Switch as ShadSwitch } from '@/components/shadcn/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/shadcn/toggle-group';
import { Label } from '@/components/shadcn/label';
import { Avatar as ShadAvatar, AvatarFallback } from '@/components/shadcn/avatar';
import { Skeleton as ShadSkeleton } from '@/components/shadcn/skeleton';

/* ════════════════════════════════════════════════════════════════════
   Shared UI primitives — thin wrappers over shadcn/ui (components/shadcn).
   The props here are the app's stable API; pages never import shadcn directly
   for these, so the look can change in one place.
   ════════════════════════════════════════════════════════════════════ */

/* ── Spinner & Button ─────────────────────────────────────────────── */

/** Only for in-button loading. Content loading uses <Skeleton>. */
export function Spinner({ size = 16, className = '' }) {
  return <Loader2 size={size} className={cn('animate-spin', className)} aria-hidden="true" />;
}

const BTN_VARIANT = { primary: 'default', secondary: 'outline', tertiary: 'ghost', danger: 'destructive' };
const BTN_SIZE = { sm: 'sm', md: 'default', lg: 'lg' };
const BTN_ICON = { sm: 14, md: 16, lg: 18 };

/**
 * variant: primary | secondary | tertiary | danger
 * size:    sm (36) | md (40) | lg (44)
 * loading: shows a spinner, disables the button and sets aria-busy
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon: Icon,
  children,
  className = '',
  disabled,
  ...rest
}) {
  return (
    <ShadButton
      type="button"
      {...rest}
      variant={BTN_VARIANT[variant] || 'outline'}
      size={BTN_SIZE[size] || 'default'}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn('tap', className)}
    >
      {loading ? <Spinner size={BTN_ICON[size]} /> : Icon && <Icon size={BTN_ICON[size]} aria-hidden="true" />}
      {children}
    </ShadButton>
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
  const controlId = children.props.id || id;
  const control = cloneElement(children, {
    id: controlId,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': hint || error ? descId : undefined,
  });
  return (
    <div className={className}>
      {label && (
        <Label htmlFor={controlId} className="mb-2">
          {label}
        </Label>
      )}
      {control}
      {(error || hint) && (
        <p id={descId} className={cn('mt-2 text-meta', error ? 'text-danger-text' : 'text-tertiary')}>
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
            <Label htmlFor={id} className="text-body text-primary">
              {label}
            </Label>
          )}
          {description && <p className="mt-1 text-meta text-secondary">{description}</p>}
        </div>
      )}
      <ShadSwitch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} className="tap mt-0.5" />
    </div>
  );
}

/* ── Segmented control ────────────────────────────────────────────── */

/** Compact single-choice control: options = [{ value, label, icon }]. */
export function Segmented({ value, onChange, options, label }) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(v) => v && onChange(v)}
      aria-label={label}
      size="sm"
      spacing={1}
      className="rounded-lg bg-surface-active p-1"
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          className="h-7 rounded-md px-3 text-meta text-secondary hover:bg-transparent hover:text-primary data-[state=on]:bg-surface data-[state=on]:text-primary data-[state=on]:shadow-xs"
        >
          {o.icon && <o.icon size={14} aria-hidden="true" />}
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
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
                  <Link to={b.to} className="focus-ring rounded-chip transition-colors hover:text-primary">
                    {b.label}
                  </Link>
                ) : (
                  <span aria-current="page">{b.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <h1 ref={headingRef} tabIndex={-1} className="text-heading font-bold tracking-tight outline-none">
          {title}
        </h1>
        {description && <p className="mt-0.5 max-w-2xl text-meta text-tertiary">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/* ── Avatar ───────────────────────────────────────────────────────── */

// [circle + initials classes, channel badge size]. Badges stay under ~40% of the circle so
// they sit on its edge without reaching the initials.
const AVATAR_SIZES = {
  sm: ['size-8 text-caption', 'xs'], // 32px circle, 14px badge
  md: ['size-10 text-meta', 'sm'], // 40px circle, 16px badge
  lg: ['size-14 text-title', 'md'], // 56px circle, 20px badge
};

export function initials(name = '') {
  const clean = name.replace(/[^\p{L}\p{N}\s._]/gu, '').trim();
  if (!clean) return '?';
  const parts = clean.split(/[\s._]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts.at(-1)[0] : parts[0]?.[1] || '')).toUpperCase();
}

/** Same person → same tint (1–5), from their id, or their name when there's no id. */
function avatarTint(key = '') {
  let h = 0;
  for (const ch of String(key)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return (h % 5) + 1;
}

/** Pastel initials avatar with an optional channel badge in the corner. */
export function Avatar({ name, seed, channel, size = 'md' }) {
  const [cls, badge] = AVATAR_SIZES[size] || AVATAR_SIZES.md;
  const tint = avatarTint(seed || name);
  return (
    // h-fit / w-fit: the wrapper is always exactly the circle, even in a stretched flex row,
    // so the badge stays on the circle's corner instead of the row's.
    <span className="relative inline-flex h-fit w-fit shrink-0" aria-hidden="true">
      <ShadAvatar className={cls}>
        <AvatarFallback
          className="font-semibold"
          style={{ background: `var(--avatar-${tint}-bg)`, color: `var(--avatar-${tint}-fg)` }}
        >
          {initials(name)}
        </AvatarFallback>
      </ShadAvatar>
      {channel && (
        // Sits on the circle's bottom-right edge (half in, half out), clear of the initials.
        <span className="absolute -right-1 -bottom-1 flex">
          <ChannelBadge channel={channel} size={badge} ring />
        </span>
      )}
    </span>
  );
}

/* ── Empty state & skeleton ───────────────────────────────────────── */

/**
 * Empty / no-results / all-done states: icon, short headline, one helpful line, one action.
 *   tone  'neutral' | 'good' (for "all caught up")
 *   size  'lg' (full area) | 'sm' (inline spots)
 */
export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
  secondary,
  tone = 'neutral',
  size = 'lg',
  className = '',
}) {
  const lg = size === 'lg';
  const iconTone = tone === 'good' ? 'text-success' : 'text-icon';
  return (
    <div
      className={cn(
        'flex animate-fade-in flex-col items-center justify-center text-center',
        lg ? 'px-6 py-16' : 'px-4 py-6',
        className
      )}
    >
      {Icon &&
        (lg ? (
          <div
            className={cn(
              'mb-4 grid size-12 place-items-center rounded-xl border border-border bg-surface shadow-xs',
              iconTone
            )}
          >
            <Icon size={22} aria-hidden="true" />
          </div>
        ) : (
          <Icon size={20} aria-hidden="true" className={cn('mb-2', iconTone)} />
        ))}
      <h2 className={cn('font-semibold text-primary', lg ? 'text-body-lg' : 'text-body')}>{title}</h2>
      {hint && (
        <p className={cn('mt-1 max-w-xs', lg ? 'text-body text-tertiary' : 'text-meta text-tertiary')}>{hint}</p>
      )}
      {(action || secondary) && (
        <div className={cn('flex flex-wrap items-center justify-center gap-2', lg ? 'mt-6' : 'mt-4')}>
          {action}
          {secondary}
        </div>
      )}
    </div>
  );
}

export function Skeleton({ className = '' }) {
  return <ShadSkeleton className={cn('bg-surface-active', className)} aria-hidden="true" />;
}

/* ── Menu ─────────────────────────────────────────────────────────── */

/**
 * Dropdown menu (keyboard, focus return and outside-click handled by Radix).
 *   trigger  (props) => element — spread props onto a <button>
 *   items    [{ label, icon, leading, onClick, danger, hidden, checked } | { heading }]
 *            checked = true/false shows a ✓ column (undefined = no column)
 */
export function Menu({ trigger, items, align = 'right', side = 'bottom', className = '' }) {
  const visible = items.filter((i) => !i.hidden);
  return (
    <div className={className}>
      {/* modal={false}: items often open a Modal; a modal dropdown can leave pointer-events locked. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>{trigger({})}</DropdownMenuTrigger>
        <DropdownMenuContent
          align={align === 'right' ? 'end' : 'start'}
          side={side}
          className="min-w-48 rounded-lg border-border"
        >
          {visible.map((item, i) =>
            item.heading ? (
              <div key={`h-${item.heading}`}>
                {i > 0 && <DropdownMenuSeparator className="bg-border-subtle" />}
                <DropdownMenuLabel className="text-caption font-medium text-tertiary">{item.heading}</DropdownMenuLabel>
              </div>
            ) : (
              <DropdownMenuItem
                key={item.label}
                variant={item.danger ? 'destructive' : 'default'}
                role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={item.checked}
                onSelect={() => item.onClick()}
                className="tap h-8 text-body focus:bg-surface-active"
              >
                {item.leading}
                {item.icon && <item.icon size={16} aria-hidden="true" />}
                <span className="flex-1">{item.label}</span>
                {item.checked !== undefined && (
                  <Check aria-hidden="true" className={cn('text-primary!', !item.checked && 'invisible')} />
                )}
              </DropdownMenuItem>
            )
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/* ── Modal & Drawer ───────────────────────────────────────────────── */

/* Callers mount these only while open and unmount on onClose. We keep a local
   `open` flag so the close animation can play, then call onClose once Radix has
   finished (onCloseAutoFocus fires after the exit animation). If the caller
   unmounts us itself (e.g. a Cancel button), Radix still fires onCloseAutoFocus;
   `open` is still true then, so we skip the duplicate onClose. */
function useClosable(onClose) {
  const [open, setOpen] = useState(true);
  return { open, onOpenChange: setOpen, onAfterClose: () => !open && onClose() };
}

function CloseButton({ as: Close }) {
  return (
    <Close asChild>
      <ShadButton variant="ghost" size="icon-sm" className="tap -mr-2 text-icon hover:text-primary" aria-label="Close">
        <X />
      </ShadButton>
    </Close>
  );
}

// Literal class names so Tailwind generates them (widths are passed as max-w-*).
const MODAL_WIDTH = {
  'max-w-sm': 'sm:max-w-sm',
  'max-w-md': 'sm:max-w-md',
  'max-w-lg': 'sm:max-w-lg',
  'max-w-xl': 'sm:max-w-xl',
  'max-w-2xl': 'sm:max-w-2xl',
};

/** Centered dialog. Traps focus, closes on Esc or backdrop click, restores focus on close. */
export function Modal({ title, onClose, children, footer, width = 'max-w-md' }) {
  const { open, onOpenChange, onAfterClose } = useClosable(onClose);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        onCloseAutoFocus={onAfterClose}
        className={cn(
          'gap-0 overflow-hidden rounded-none border-border bg-surface-raised p-0',
          MODAL_WIDTH[width] || 'sm:max-w-md'
        )}
      >
        <div className="flex h-14 items-center justify-between gap-4 px-5">
          <DialogTitle className="truncate text-body-lg font-semibold">{title}</DialogTitle>
          <CloseButton as={DialogClose} />
        </div>
        <div className="p-5">{children}</div>
        {footer && <div className="flex items-center justify-between gap-2 bg-surface-raised px-5 py-4">{footer}</div>}
      </DialogContent>
    </Dialog>
  );
}

/**
 * A multi-step dialog (the channel connect flows): icon + title + subtitle, an optional stepper,
 * the body and a footer, all on one white surface with no dividers. Same open/close behaviour as Modal.
 */
export function FlowModal({ icon, title, subtitle, stepper, onClose, children, footer, width = 'max-w-xl' }) {
  const { open, onOpenChange, onAfterClose } = useClosable(onClose);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        onCloseAutoFocus={onAfterClose}
        onInteractOutside={(e) => e.preventDefault()} // a stray click shouldn't lose a half-done connection
        className={cn(
          'max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-card border-border bg-surface p-0',
          MODAL_WIDTH[width] || 'sm:max-w-xl'
        )}
      >
        <div className="flex items-center gap-3 px-6 pt-5 pb-4">
          {icon}
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-body-lg font-semibold text-primary">{title}</DialogTitle>
            {subtitle && <p className="text-meta text-secondary">{subtitle}</p>}
          </div>
          <CloseButton as={DialogClose} />
        </div>
        {stepper && <div className="px-6 pb-5">{stepper}</div>}
        <div className="space-y-4 px-6 pt-1 pb-5">{children}</div>
        {footer && <div className="flex flex-wrap items-center gap-2.5 px-6 pt-1 pb-5">{footer}</div>}
      </DialogContent>
    </Dialog>
  );
}

/** Slide-over panel from the right edge. Same behaviour as Modal. */
export function Drawer({ title, onClose, children, width = 'w-[min(360px,100vw)]' }) {
  const { open, onOpenChange, onAfterClose } = useClosable(onClose);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        aria-describedby={undefined}
        onCloseAutoFocus={onAfterClose}
        className={cn('gap-0 border-border bg-surface-raised p-0 sm:max-w-none', width)}
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border px-4">
          <SheetTitle className="truncate text-body font-semibold">{title}</SheetTitle>
          <CloseButton as={SheetClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
