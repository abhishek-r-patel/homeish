// Render P41 statement filters, downloads and summary figures.
import { Banner } from '@/components/ui/feedback';
import { Card, StatTile } from '@/components/ui/data-display';
import { getExpenseStatements } from '@/modules/expense/server/book-read-operations';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

export function StatementPeriodSection({
  locale,
  range,
  statements,
}: {
  locale: Locale;
  range: { from: string; to: string };
  statements: Awaited<ReturnType<typeof getExpenseStatements>>;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const formatDate = (value: string) =>
    formatLocalizedDate(new Date(`${value}T00:00:00.000Z`), locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const money = (value: number) => formatLocalizedCurrency(value, locale);
  const percent = (value: number | null) =>
    value === null ? '—' : `${value.toFixed(2)}%`;
  const rangeQuery = new URLSearchParams(range);
  const statementPdf = new URLSearchParams({
    ...range,
    report: 'statements',
    format: 'pdf',
  });
  const fieldClass =
    'min-h-12 min-w-0 rounded-md border border-rule-strong bg-surface px-space-3';
  return (
    <>
      <Card title={t('Statement period')}>
        <form
          method="get"
          className="grid min-w-0 gap-space-3 medium:grid-cols-3"
        >
          <label className="grid min-w-0 gap-space-1">
            {t('From')}
            <input
              type="date"
              name="from"
              defaultValue={range.from}
              className={fieldClass}
            />
          </label>
          <label className="grid min-w-0 gap-space-1">
            {t('To')}
            <input
              type="date"
              name="to"
              defaultValue={range.to}
              className={fieldClass}
            />
          </label>
          <button
            type="submit"
            className="min-h-12 self-end rounded-md border border-rule"
          >
            {t('Show statements')}
          </button>
        </form>
        <p className="mt-space-3 text-caption text-ink-muted">
          {t('{from} to {to}. Read-only; periods up to two years.', {
            from: formatDate(statements.from),
            to: formatDate(statements.to),
          })}
        </p>
        <div className="mt-space-3 flex flex-wrap gap-space-4">
          <a
            className="text-brand underline"
            href={`/api/expense/export?${rangeQuery}&report=statements&format=csv`}
          >
            {t('Download statements CSV')}
          </a>
          <a
            className="text-brand underline"
            href={`/api/expense/export?${statementPdf}`}
          >
            {t('Download statements PDF')}
          </a>
        </div>
      </Card>

      {!statements.identity_matches ? (
        <Banner tone="danger" title={t('The statement does not reconcile')}>
          {t(
            'Refresh the report and contact an administrator before using it.',
          )}
        </Banner>
      ) : null}

      <div className="grid min-w-0 gap-space-3 medium:grid-cols-2 wide:grid-cols-4">
        <StatTile
          label={t('Average monthly expenditure')}
          value={`${money(statements.figures.average_monthly_expense_paise)} · ${statements.figures.average_months} ${t('months')}`}
        />
        <StatTile
          label={t('Months of cash cover')}
          value={
            statements.figures.cash_cover_months === null
              ? t('Not available')
              : statements.figures.cash_cover_months.toFixed(2)
          }
        />
        <StatTile
          label={t('Income change from last year')}
          value={percent(statements.figures.income_change_percent)}
        />
        <StatTile
          label={t('Expenditure change from last year')}
          value={percent(statements.figures.expenditure_change_percent)}
        />
      </div>
    </>
  );
}
