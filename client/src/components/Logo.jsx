import { cn } from '@/lib/utils';

/** Brand mark — or, with `letter`, a business's square initial tile; with `src`, the business's logo. */
function Logo({ className = 'size-8 text-meta', letter = 'C', src }) {
  if (src)
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className={cn('shrink-0 rounded-lg border border-border bg-surface object-cover', className)}
      />
    );
  return (
    <div
      aria-hidden="true"
      className={cn('grid shrink-0 place-items-center rounded-lg bg-accent font-semibold text-on-accent', className)}
    >
      {letter}
    </div>
  );
}
export default Logo;
