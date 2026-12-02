import { useId } from 'react';
import { SiInstagram, SiWhatsapp } from '@icons-pack/react-simple-icons';

/* Third-party brand marks. Their colours live in tokens.css (--brand-*). */

/** Instagram logo filled with the official gradient (Simple Icons only ships a flat pink). */
function InstagramMark({ size }) {
  const id = `ig-${useId().replace(/:/g, '')}`;
  return (
    <span className="relative inline-flex shrink-0">
      <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={id} cx="30%" cy="107%" r="150%">
            <stop offset="0%" stopColor="var(--brand-ig-1)" />
            <stop offset="5%" stopColor="var(--brand-ig-1)" />
            <stop offset="45%" stopColor="var(--brand-ig-2)" />
            <stop offset="60%" stopColor="var(--brand-ig-3)" />
            <stop offset="90%" stopColor="var(--brand-ig-4)" />
          </radialGradient>
        </defs>
      </svg>
      <SiInstagram size={size} color={`url(#${id})`} title="Instagram" />
    </span>
  );
}

/** The real, full-colour brand logo for a channel. */
export function ChannelLogo({ channel, size = 18, className = '' }) {
  return (
    <span className={`inline-flex shrink-0 ${className}`}>
      {channel === 'whatsapp' ? <SiWhatsapp size={size} color="var(--brand-whatsapp)" title="WhatsApp" /> : <InstagramMark size={size} />}
    </span>
  );
}

const SIZES = { xs: ['h-4 w-4', 10], sm: ['h-5 w-5', 12], md: ['h-6 w-6', 14], lg: ['h-8 w-8', 18] };

/** Brand logo on a small disc with a hairline edge — used on avatar corners and list rows. */
export default function ChannelBadge({ channel, size = 'sm', ring = false }) {
  const [box, glyph] = SIZES[size] || SIZES.sm;
  return (
    <span className={`inline-grid ${box} shrink-0 place-items-center rounded-full border border-border bg-surface ${ring ? 'ring-2 ring-surface' : ''}`}>
      <ChannelLogo channel={channel} size={glyph} />
    </span>
  );
}
