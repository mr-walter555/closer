import { useEffect, useMemo, useState } from 'react';
import { ChartColumn, RotateCw, Sparkles } from '@/lib/icons';
import { Send } from 'lucide-react';
import { useApi } from '@/lib/api';
import { money, useFetch } from '@/lib/hooks';
import { usePageFocus } from '@/lib/usePageFocus';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { Button, EmptyState, Skeleton } from '@/components/ui';
import { Card } from '@/components/shadcn/card';
import { cn } from '@/lib/utils';
import { toast } from '@/components/Toast';

/*
  Money Brief — the narrative Closer writes every morning about yesterday: money, customers,
  and what to do today. The server cron writes one at 07:00 business time; this page also lets
  the owner generate or regenerate a day on demand.
*/

const ymd = (d) => d.toISOString().slice(0, 10);

function yesterdayIn(timeZone = 'Africa/Lagos') {
  try {
    const key = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(Date.now() - 86400000));
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return key;
  } catch {
    /* fall through */
  }
  return ymd(new Date(Date.now() - 86400000));
}

function longDate(day) {
  return new Date(`${day}T12:00:00`).toLocaleDateString('en-NG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
function shortDate(day) {
  return new Date(`${day}T12:00:00`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
}

export default function Brief() {
  useDocumentTitle('Money Brief');
  const headingRef = usePageFocus();
  const api = useApi();
  const business = useFetch('/business');
  const briefs = useFetch('/briefs');
  const [selectedDate, setSelectedDate] = useState('');
  const [genDate, setGenDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);

  const tz = business.data?.timezone || 'Africa/Lagos';
  const currency = business.data?.currency || 'NGN';

  useEffect(() => {
    if (business.data && !genDate) setGenDate(yesterdayIn(business.data.timezone));
  }, [business.data, genDate]);

  const list = useMemo(() => [...(briefs.data || [])].sort((a, b) => b.date.localeCompare(a.date)), [briefs.data]);
  const selected = list.find((b) => b.date === selectedDate) || list[0] || null;

  const sendWhatsApp = async () => {
    if (!selected) return;
    setSending(true);
    try {
      await api(`/briefs/${selected._id}/whatsapp`, { method: 'POST' });
      toast.success('Money Brief sent to your WhatsApp');
    } catch (e) {
      toast.error(`Couldn't send to WhatsApp. ${e.message}`);
    } finally {
      setSending(false);
    }
  };

  const generate = async () => {
    setBusy(true);
    try {
      const created = await api('/briefs/generate', { method: 'POST', body: genDate ? { date: genDate } : {} });
      await briefs.reload();
      setSelectedDate(created.date);
      toast.success(`Brief ready for ${shortDate(created.date)}`);
    } catch (e) {
      toast.error(`Couldn't generate the brief. ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="page-wrap px-4 pt-6 pb-16 sm:px-6 lg:px-8">
        <header className="flex flex-wrap items-start justify-between gap-4 pb-6">
          <div className="min-w-0">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="text-heading font-bold tracking-tight text-primary outline-none"
            >
              Money Brief
            </h1>
            <p className="mt-0.5 text-meta text-tertiary">
              Yesterday's sales, conversations and follow-ups. Written every morning at 7:00 ({tz}).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="brief-date">
              Day to generate
            </label>
            <input
              id="brief-date"
              type="date"
              className="input h-9 w-auto tabular-nums"
              value={genDate}
              max={yesterdayIn(tz)}
              onChange={(e) => setGenDate(e.target.value)}
            />
            {selected && business.data?.ownerWhatsApp && (
              <Button variant="secondary" icon={Send} loading={sending} onClick={sendWhatsApp}>
                Send to WhatsApp
              </Button>
            )}
            <Button
              variant="primary"
              icon={busy ? RotateCw : Sparkles}
              loading={busy}
              disabled={!genDate}
              onClick={generate}
            >
              {busy ? 'Writing…' : 'Generate brief'}
            </Button>
          </div>
        </header>

        {briefs.loading && !briefs.data ? (
          <div className="space-y-4" role="status" aria-label="Loading briefs">
            <Skeleton className="h-64 rounded-card" />
            <Skeleton className="h-40 rounded-card" />
          </div>
        ) : !selected ? (
          <Card className="grid place-items-center py-16">
            <EmptyState
              icon={ChartColumn}
              title="No brief yet"
              hint="Pick a day and generate the first one. After that, Closer writes one every morning."
              action={
                <Button variant="primary" loading={busy} onClick={generate}>
                  Generate for {genDate ? shortDate(genDate) : 'yesterday'}
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Card className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-caption font-semibold tracking-wide text-tertiary uppercase">Money Brief</p>
                    <h2 className="mt-0.5 text-title font-bold text-primary">{longDate(selected.date)}</h2>
                  </div>
                  <span className="rounded-chip bg-success-subtle px-2 py-1 text-caption font-semibold text-success-text">
                    {money(selected.stats?.revenue || 0, currency)} paid
                  </span>
                </div>

                {selected.summary ? (
                  <p className="text-body leading-relaxed whitespace-pre-line text-primary">{selected.summary}</p>
                ) : (
                  <p className="text-body text-tertiary">No summary was written for this day.</p>
                )}

                <dl className="grid grid-cols-2 gap-4 border-t border-border-subtle pt-4 sm:grid-cols-3">
                  <Stat label="Revenue" value={money(selected.stats?.revenue || 0, currency)} />
                  <Stat label="Paid orders" value={selected.stats?.ordersPaid ?? 0} />
                  <Stat label="Conversations" value={selected.stats?.conversations ?? 0} />
                  <Stat label="New customers" value={selected.stats?.newCustomers ?? 0} />
                  <Stat
                    label={`${business.data?.agent?.displayName || 'AI'} replies`}
                    value={selected.stats?.aiReplies ?? 0}
                  />
                  <Stat label="Team replies" value={selected.stats?.humanReplies ?? 0} />
                </dl>
              </Card>

              {selected.stats?.pendingPayments?.count > 0 && (
                <Card variant="warning">
                  <p className="text-body font-semibold text-primary">
                    {selected.stats.pendingPayments.count} unpaid payment request
                    {selected.stats.pendingPayments.count === 1 ? '' : 's'} worth{' '}
                    {money(selected.stats.pendingPayments.value, currency)}
                  </p>
                  <p className="mt-1 text-meta text-secondary">Open the Orders page to follow up on them.</p>
                </Card>
              )}

              {selected.stats?.topProducts?.length > 0 && (
                <Card>
                  <h3 className="text-body font-semibold text-primary">Best sellers that day</h3>
                  <ul className="mt-3 space-y-2">
                    {selected.stats.topProducts.map((p) => (
                      <li key={p.name} className="flex items-center justify-between gap-3 text-meta">
                        <span className="min-w-0 truncate text-primary">{p.name}</span>
                        <span className="shrink-0 tabular-nums text-secondary">
                          {p.quantity} sold · {money(p.revenue, currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>

            <aside aria-label="Earlier briefs">
              <Card padding="none">
                <h2 className="px-5 pt-5 pb-3 text-body font-semibold text-primary">Earlier briefs</h2>
                {list.length <= 1 ? (
                  <p className="px-5 pb-5 text-meta text-tertiary">Past briefs will show up here.</p>
                ) : (
                  <ul className="divide-y divide-border-subtle">
                    {list.map((b) => {
                      const active = b.date === selected.date;
                      return (
                        <li key={b.date}>
                          <button
                            type="button"
                            onClick={() => setSelectedDate(b.date)}
                            aria-current={active ? 'true' : undefined}
                            className={cn(
                              'flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-surface-hover',
                              active && 'bg-surface-hover'
                            )}
                          >
                            <span className="min-w-0">
                              <span className={cn('block text-meta text-primary', active && 'font-semibold')}>
                                {shortDate(b.date)}
                              </span>
                              <span className="block truncate text-caption text-tertiary">
                                {(b.summary || '').slice(0, 60)}
                              </span>
                            </span>
                            <span className="shrink-0 text-meta font-semibold tabular-nums text-primary">
                              {money(b.stats?.revenue || 0, currency)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <dt className="text-caption text-tertiary">{label}</dt>
      <dd className="mt-0.5 text-body-lg font-bold tabular-nums text-primary">{value}</dd>
    </div>
  );
}
