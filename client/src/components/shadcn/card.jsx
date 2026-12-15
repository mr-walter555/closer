import { cn } from '@/lib/utils';

/*
  The app's one card (shadcn's Card, restyled to the Maritime tokens).

    <Card>…</Card>                          white card, 20px padding
    <Card variant="navy">                   solid navy (Handled by Ada, How Ada answers)
    <Card variant="warning">                buoy-orange tint (needs attention, low stock)
    <Card padding="none">                   flush: tables and strips run edge to edge
    <Card padding="lg">                     20px on phones, 24px from `sm`
    <Card as="section" aria-label="…">      pick the element that fits (section, aside, article)

  Inside: CardHeader (title on the left, CardAction / a note on the right), CardTitle,
  CardDescription, CardContent, CardFooter — all optional.
*/

const VARIANTS = {
  default: 'border border-border bg-surface text-primary shadow-xs',
  navy: 'bg-accent text-on-accent shadow-sm',
  warning: 'border border-warning-border bg-warning-subtle text-primary',
};

const PADDING = {
  none: 'overflow-hidden',
  md: 'p-5',
  lg: 'p-5 sm:p-6',
};

function Card({ as: Comp = 'div', variant = 'default', padding = 'md', className, ...props }) {
  return (
    <Comp data-slot="card" className={cn('rounded-card', VARIANTS[variant], PADDING[padding], className)} {...props} />
  );
}

function CardHeader({ className, ...props }) {
  return (
    <div
      data-slot="card-header"
      className={cn('flex flex-wrap items-start justify-between gap-x-4 gap-y-1', className)}
      {...props}
    />
  );
}

function CardTitle({ as: Comp = 'h2', className, ...props }) {
  return <Comp data-slot="card-title" className={cn('text-body-lg font-bold text-primary', className)} {...props} />;
}

function CardDescription({ className, ...props }) {
  return <p data-slot="card-description" className={cn('text-meta text-tertiary', className)} {...props} />;
}

function CardAction({ className, ...props }) {
  return <div data-slot="card-action" className={cn('shrink-0', className)} {...props} />;
}

function CardContent({ className, ...props }) {
  return <div data-slot="card-content" className={className} {...props} />;
}

function CardFooter({ className, ...props }) {
  return <div data-slot="card-footer" className={cn('flex items-center gap-2', className)} {...props} />;
}

export { Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent };
