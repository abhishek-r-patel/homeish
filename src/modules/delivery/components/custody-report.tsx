// Show aggregate stock, age and flow totals without private pickup fields.
import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';
import type { CustodySummary } from '@/modules/delivery/schemas/custody';
import type { MessageValues } from '@/core/i18n/messages';
import type { z } from 'zod';
import type { caseSummarySchema } from '@/modules/delivery/server/reports';

export function CustodyReport({
  from,
  locale,
  report,
  through,
  canExport,
  caseSummaries,
}: {
  from: string;
  locale: 'en' | 'hi';
  report: CustodySummary;
  through: string;
  canExport: boolean;
  caseSummaries: readonly z.infer<typeof caseSummarySchema>[number][];
}) {
  const t = (source: string, values?: MessageValues) =>
    translateMessage(locale, source, values);
  return (
    <Card
      description={t(
        report.cutoverAt
          ? 'Only new custody-format events are included in operational totals.'
          : 'Custody reporting begins after cutover.',
      )}
      title={t('Custody Report')}
    >
      {report.stock.length ? (
        <div className="grid gap-space-3 sm:grid-cols-2">
          {report.stock.map((row) => (
            <section
              className="rounded-md border border-rule p-space-3"
              key={row.desk}
            >
              <h2 className="font-semibold">{row.desk}</h2>
              <p className="text-caption text-ink-muted">
                {row.total} {t('held')} · {row.overdue} {t('overdue')}
              </p>
              <p className="text-caption">
                {row.under24h} {t('under 24 hours')} · {row.under72h}{' '}
                {t('24–72 hours')} · {row.over72h} {t('72 hours or more')}
              </p>
            </section>
          ))}
        </div>
      ) : (
        <p className="text-body text-ink-muted">
          {t('No custody stock is currently held.')}
        </p>
      )}
      <div className="mt-space-4 rounded-md bg-surface-muted p-space-3">
        <p className="font-semibold">{t('Pickup Time')}</p>
        <p>
          {report.pickup.meanMinutes === null
            ? t('No completed pickups in this period.')
            : t('{minutes} minutes on average', {
                minutes: report.pickup.meanMinutes,
              })}
        </p>
      </div>
      {canExport ? (
        <a
          className="mt-space-4 inline-flex min-h-12 w-fit items-center rounded-md border border-rule-strong px-space-4 font-semibold"
          href={`/api/deliveries/export?from=${encodeURIComponent(from)}&through=${encodeURIComponent(through)}`}
        >
          {t('Export Aggregate CSV')}
        </a>
      ) : null}
      <section
        className="mt-space-4 grid gap-space-2"
        aria-label={t('Case Summary')}
      >
        <h2 className="font-semibold">{t('Case Summary')}</h2>
        {caseSummaries.length ? (
          caseSummaries.map((item) => (
            <p
              className="rounded-md border border-rule p-space-3 text-caption"
              key={item.id}
            >
              {t(item.kind)} · {t(item.state)} · {item.desk ?? '—'} ·{' '}
              {t(item.ageBand)}
            </p>
          ))
        ) : (
          <p className="text-caption text-ink-muted">
            {t('No custody cases in this period.')}
          </p>
        )}
      </section>
    </Card>
  );
}
