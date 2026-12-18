// Show and export the P69 current-outcome totals without private Duty detail.
import Link from 'next/link';
import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';

type SummaryRow = {
  due_date_ist: string;
  outcome: string;
  count: number;
};

export function DutyReport({
  rows,
  locale,
}: {
  rows: SummaryRow[];
  locale: 'en' | 'hi';
}) {
  const t = (source: string) => translateMessage(locale, source);
  const totals = new Map<string, number>();
  for (const row of rows) {
    totals.set(row.outcome, (totals.get(row.outcome) ?? 0) + row.count);
  }
  const now = new Date();
  const through = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const start = new Date(`${through}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 29);
  const from = start.toISOString().slice(0, 10);
  return (
    <Card
      title={t('Thirty-Day Outcome Summary')}
      description={t(
        'Each Duty counts once in its latest state. Reopened work leaves its earlier outcome.',
      )}
    >
      <div className="grid gap-space-3">
        <dl className="grid gap-space-3 large:grid-cols-3">
          {Array.from(totals).map(([outcome, count]) => (
            <div
              className="rounded-md bg-surface-sunken p-space-3"
              key={outcome}
            >
              <dt className="text-caption text-ink-muted">{t(outcome)}</dt>
              <dd className="text-heading font-semibold">{count}</dd>
            </div>
          ))}
        </dl>
        {!rows.length ? (
          <p className="text-body text-ink-muted">
            {t('No Duties are in this summary window.')}
          </p>
        ) : null}
        <Link
          className="text-body text-brand underline"
          href={`/api/duties/export?from=${from}&through=${through}`}
        >
          {t('Download CSV')}
        </Link>
      </div>
    </Card>
  );
}
