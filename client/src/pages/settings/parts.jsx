import { useId, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Copy, Monitor, Moon, Sun } from '@/lib/icons';
import { Plus, Trash2, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/shadcn/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/shadcn/command';
import { Input } from '@/components/shadcn/input';
import { Label } from '@/components/shadcn/label';
import { Button } from '@/components/shadcn/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/shadcn/tooltip';
import { Switch as ShadSwitch } from '@/components/shadcn/switch';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/shadcn/avatar';
import { Badge } from '@/components/shadcn/badge';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/shadcn/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/shadcn/select';
import { Field } from '../../components/ui';
import { toast } from '../../components/Toast';
import { cn } from '@/lib/utils';

/* ── Building blocks ──────────────────────────────────────────────── */

/** A settings group: a card with a title, an optional badge on the right, then fields. */
export function SettingsCard({ title, aside, className, wide = false, children }) {
  return (
    <Card as="section" padding="lg" className={className}>
      <CardHeader className="items-center gap-4">
        <CardTitle as="h3" className="min-w-0 text-body-lg">
          {title}
        </CardTitle>
        {aside && <CardAction>{aside}</CardAction>}
      </CardHeader>
      {/* Tighter label → field gap in settings only (Field's shared default is 8px). Switch labels have no mb-2, so they're untouched. */}
      <CardContent className={cn('mt-3 space-y-4 [&_[data-slot=label].mb-2]:mb-1.5', !wide && 'max-w-md')}>
        {children}
      </CardContent>
    </Card>
  );
}

/**
 * A settings row: title and a short description on the left (about a third), fields on the right.
 * Rows are separated by a thin line. Stacks on narrow screens.
 */
export function SettingsRow({ title, description, children, className, wide = false }) {
  return (
    <section
      className={cn(
        'grid gap-x-10 gap-y-4 border-b border-border py-8 first:pt-0 last:border-b-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]',
        className
      )}
    >
      <div className="min-w-0">
        <h2 className="text-body-lg font-semibold text-primary">{title}</h2>
        {description && <p className="mt-1.5 text-body text-secondary">{description}</p>}
      </div>
      {/* Fields column stops at ~40rem so labels and fields stay close; `wide` rows go further. */}
      <div className={cn('min-w-0 space-y-4 [&_[data-slot=label].mb-2]:mb-1.5', !wide && 'max-w-[40rem]')}>
        {children}
      </div>
    </section>
  );
}

export function ConnectionBadge({ on }) {
  return (
    <Badge
      variant="outline"
      className={cn('gap-1.5', on ? 'border-success-border bg-success-subtle text-success-text' : 'text-tertiary')}
    >
      <span className={cn('size-1.5 rounded-full', on ? 'bg-success' : 'bg-icon-muted')} aria-hidden="true" />
      {on ? 'Connected' : 'Not connected'}
    </Badge>
  );
}

/** Write-only secret: never shown back, only replaced. */
export function SecretField({ label, saved, value, onChange, placeholder = 'Paste it here', className }) {
  return (
    <Field label={label} hint={saved ? 'Saved. Leave blank to keep it.' : undefined} className={className}>
      <Input
        type="password"
        autoComplete="off"
        spellCheck={false}
        placeholder={saved ? '••••••••••••' : placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

export function CopyField({ label, value, hint }) {
  const id = useId();
  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => toast.success(`${label} copied`),
      () => toast.error("Couldn't copy. Your browser blocked clipboard access.")
    );
  return (
    <div>
      <Label htmlFor={id} className="mb-2">
        {label}
      </Label>
      <div className="flex gap-2">
        <Input
          id={id}
          readOnly
          value={value}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className="text-meta"
          onFocus={(e) => e.target.select()}
        />
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button type="button" variant="outline" size="icon" onClick={copy} aria-label={`Copy ${label}`}>
                <Copy size={14} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Copy</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-2 text-meta text-tertiary">
          {hint}
        </p>
      )}
    </div>
  );
}

/* ── Logo ─────────────────────────────────────────────────────────── */

const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const LOGO_MAX_FILE = 5 * 1024 * 1024; // what we accept from the computer
const LOGO_SIZE = 256; // px, square
const LOGO_MAX_CHARS = 400_000; // the server's limit (≈300KB)

/** Centre-crops an image file to a square and shrinks it to 256×256, as a WebP (or PNG) data URL. */
function shrinkLogo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = LOGO_SIZE;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        img,
        (img.naturalWidth - side) / 2,
        (img.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        LOGO_SIZE,
        LOGO_SIZE
      );
      let out = canvas.toDataURL('image/webp', 0.9); // browsers without WebP encoding return a PNG instead
      if (out.length > LOGO_MAX_CHARS) out = canvas.toDataURL('image/jpeg', 0.85);
      resolve(out);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file couldn't be read as an image."));
    };
    img.src = url;
  });
}

/** Square logo preview with Upload / Remove. Saved with the rest of Settings. */
export function LogoField({ name, logo, onChange }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  // Up to two initials, e.g. "Ada's Closet" → "AC".
  const initials =
    (name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || '?';

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so choosing the same file again still fires
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) return toast.error('Choose a PNG, JPG or WebP image.');
    if (file.size > LOGO_MAX_FILE) return toast.error('That image is over 5MB. Choose a smaller one.');
    setBusy(true);
    try {
      onChange(await shrinkLogo(file));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    // Big round logo with "Edit logo" and a bin button under it (like a profile photo).
    <div className="flex flex-col items-center gap-3">
      <Avatar className="size-36">
        {logo && <AvatarImage src={logo} alt="Your logo" className="object-cover" />}
        <AvatarFallback className="bg-accent text-[2.5rem] font-bold text-on-accent" aria-hidden="true">
          {initials}
        </AvatarFallback>
      </Avatar>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-full"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
        >
          {busy ? 'Preparing…' : 'Edit logo'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          className="rounded-full"
          onClick={() => onChange(null)}
          disabled={!logo}
          aria-label="Remove logo"
        >
          <Trash2 size={16} aria-hidden="true" />
        </Button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={LOGO_TYPES.join(',')}
        onChange={pick}
        className="hidden"
        aria-label="Upload logo"
      />
    </div>
  );
}

/* ── General ──────────────────────────────────────────────────────── */

export const THEMES = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

// Only currencies Paystack can charge in: anything else would break payment links.
const CURRENCIES = [
  { value: 'NGN', label: 'Nigerian naira (₦)' },
  { value: 'GHS', label: 'Ghanaian cedi (GH₵)' },
  { value: 'KES', label: 'Kenyan shilling (KSh)' },
  { value: 'ZAR', label: 'South African rand (R)' },
  { value: 'USD', label: 'US dollar ($)' },
];

/** Every IANA time zone as "Lagos (GMT+1) — Africa/Lagos", built once on first use. */
let zoneOptions = null;
export function timeZones() {
  if (zoneOptions) return zoneOptions;
  const ids = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['Africa/Lagos'];
  const now = new Date();
  zoneOptions = ids.map((id) => {
    let offset = '';
    try {
      offset =
        new Intl.DateTimeFormat('en-GB', { timeZone: id, timeZoneName: 'shortOffset' })
          .formatToParts(now)
          .find((p) => p.type === 'timeZoneName')?.value || '';
    } catch {
      /* unknown to this browser: no offset */
    }
    const city = id.split('/').at(-1).replace(/_/g, ' ');
    return { value: id, label: `${city}${offset ? ` (${offset})` : ''} — ${id}` };
  });
  return zoneOptions;
}

/** Currency: shadcn Select (Radix). `id` comes from <Field> so the label points at the trigger. */
export function CurrencySelect({ id, value, onChange, ...aria }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full" {...aria}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" className="w-(--radix-select-trigger-width)">
        {CURRENCIES.map((c) => (
          <SelectItem key={c.value} value={c.value} className="focus:bg-surface-active">
            {c.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Time zone: a searchable shadcn combobox (Popover + Command/cmdk) — ~400 zones, so type to find one. */
export function TimeZonePicker({ id, value, zones, onChange, ...aria }) {
  const [open, setOpen] = useState(false);
  const current = zones.find((z) => z.value === value);
  return (
    // modal: lets the list scroll while the Settings dialog has locked page scrolling.
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          id={id}
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between px-3 font-normal has-[>svg]:px-3"
          {...aria}
        >
          <span className="truncate">{current?.label || value}</span>
          <ChevronsUpDown className="text-icon" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
        <Command>
          <CommandInput placeholder="Search city or region…" />
          <CommandList>
            <CommandEmpty>No time zone found.</CommandEmpty>
            <CommandGroup>
              {/* Keep a saved zone selectable even if this browser doesn't list it. */}
              {!current && (
                <CommandItem value={value} onSelect={() => setOpen(false)}>
                  {value}
                </CommandItem>
              )}
              {zones.map((z) => (
                <CommandItem
                  key={z.value}
                  value={z.label}
                  onSelect={() => {
                    onChange(z.value);
                    setOpen(false);
                  }}
                >
                  <span className="flex-1 truncate">{z.label}</span>
                  {z.value === value && <Check className="text-primary" aria-hidden="true" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export const TONES = [
  { value: 'formal', label: 'Formal' },
  { value: 'warm', label: 'Warm' },
  { value: 'playful', label: 'Playful' },
  { value: 'pidgin', label: 'Pidgin-friendly' },
];
export const MAX_DISCOUNT = 30;

/** Label on the left, switch on the right — compact, for rows inside a card. */
export function SwitchRow({ label, checked, onChange }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="text-meta text-secondary">
        {label}
      </label>
      <ShadSwitch id={id} checked={Boolean(checked)} onCheckedChange={onChange} className="tap" />
    </div>
  );
}

/** Words that make the agent hand a chat to you: removable chips and an inline "+ Add word". */
export function KeywordChips({ words, onChange }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const add = () => {
    const w = draft.trim().toLowerCase();
    if (w && !words.includes(w)) onChange([...words, w]);
    setDraft('');
    setAdding(false);
  };
  return (
    <ul className="flex flex-wrap items-center gap-2" aria-label="Hand-over words">
      {words.map((w) => (
        <li
          key={w}
          className="inline-flex h-7 items-center gap-1 rounded-full border border-warning-border bg-warning-subtle pr-1 pl-3 text-meta font-medium text-warning-text"
        >
          {w}
          <button
            type="button"
            onClick={() => onChange(words.filter((x) => x !== w))}
            aria-label={`Remove ${w}`}
            className="focus-ring tap grid size-5 place-items-center rounded-full hover:bg-warning-border/50"
          >
            <X size={12} aria-hidden="true" />
          </button>
        </li>
      ))}
      <li>
        {adding ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={add}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
              if (e.key === 'Escape') {
                setDraft('');
                setAdding(false);
              }
            }}
            placeholder="Type a word"
            aria-label="New hand-over word"
            className="h-7 w-32 rounded-full border border-accent bg-surface px-3 text-meta text-primary outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="focus-ring inline-flex h-7 items-center gap-1 rounded-full border border-border bg-surface px-3 text-meta font-medium text-primary hover:bg-surface-hover"
          >
            <Plus size={12} aria-hidden="true" /> Add word
          </button>
        )}
      </li>
    </ul>
  );
}
