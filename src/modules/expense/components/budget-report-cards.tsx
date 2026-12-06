// Render P42.5 actuals, month-by-head and cash-flow report cards.
import { Card } from '@/components/ui/record-display';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import { ExpenseBudgetReportTable } from '@/modules/expense/components/budget-report-table';
import { ExpenseBudgetReport } from '@/modules/expense/schemas/budget-read-validation';

export function BudgetReportCards({
  budgetExport,
  currentFinancialYear,
  expenseToday,
  financialYear,
  locale,
  report,
}: {
  budgetExport: string;
  currentFinancialYear: number;
  expenseToday: string;
  financialYear: number;
  locale: Locale;
  report: ExpenseBudgetReport;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      <Card
        title={t('Budget Against Actual')}
        description={t('Plan and actual figures are shown to {date}.', {
          date: report.as_of,
        })}
      >
        <form
          className="mb-space-4 flex flex-wrap items-end gap-space-3"
          method="get"
        >
          <input type="hidden" name="year" value={financialYear} />
          <label className="grid gap-space-1">
            {t('As Of')}
            <input
              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
              type="date"
              name="asOf"
              min={`${financialYear}-04-01`}
              max={
                financialYear === currentFinancialYear
                  ? expenseToday
                  : `${financialYear + 1}-03-31`
              }
              defaultValue={report.as_of}
            />
          </label>
          <button
            className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
            type="submit"
          >
            {t('Update Report')}
          </button>
        </form>
        <ExpenseBudgetReportTable locale={locale} report={report} />
        <div className="mt-space-3 flex flex-wrap gap-space-4">
          <a
            className="text-brand underline"
            href={`/api/expense/export?${budgetExport}&format=csv`}
          >
            {t('Download Budget CSV')}
          </a>
          <a
            className="text-brand underline"
            href={`/api/expense/export?${budgetExport}&format=pdf`}
          >
            {t('Download Budget PDF')}
          </a>
        </div>
      </Card>
      <Card title={t('Month by Head')}>
        <div className="overflow-x-auto">
          <table className="min-w-[64rem] w-full border-collapse text-caption">
            <thead>
              <tr>
                <th className="sticky left-0 bg-surface p-space-2">
                  {t('Head')}
                </th>
                {report.months.map((month) => (
                  <th className="p-space-2" key={month.month}>
                    {formatLocalizedDate(
                      new Date(`${month.month}T00:00:00.000Z`),
                      locale,
                      {
                        month: 'short',
                        year: 'numeric',
                        timeZone: 'UTC',
                      },
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.summary.map((summary) => (
                <tr
                  className="border-t border-rule"
                  key={`${summary.category_id}:${summary.income_type}`}
                >
                  <th className="sticky left-0 bg-surface p-space-2 text-left font-normal">
                    {summary.name}
                  </th>
                  {report.months.map((month) => {
                    const head = month.heads.find(
                      (candidate) =>
                        candidate.category_id === summary.category_id &&
                        candidate.income_type === summary.income_type,
                    );
                    return (
                      <td className="p-space-2 text-right" key={month.month}>
                        <span>
                          {formatLocalizedCurrency(
                            head?.budget_paise ?? 0,
                            locale,
                          )}
                        </span>
                        <br />
                        <span className="text-ink-muted">
                          {t('Actual')}{' '}
                          {formatLocalizedCurrency(
                            head?.actual_paise ?? 0,
                            locale,
                          )}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card
        title={t('Cash Flow')}
        description={t(
          'Cash flow is separate from the budget difference and any surplus.',
        )}
      >
        <p className="mb-space-3 text-caption text-ink-muted">
          {report.forecast_method === 'average_3_months'
            ? t(
                'Estimates use the average of the last {count} complete months.',
                {
                  count: report.months_averaged,
                },
              )
            : report.forecast_method === 'budget'
              ? t('Unfinished months use the approved budget as an estimate.')
              : t('No forecast is applied.')}
        </p>
        <div className="overflow-x-auto">
          <table className="min-w-[48rem] w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-rule">
                <th className="sticky left-0 bg-surface p-space-2">
                  {t('Month')}
                </th>
                <th className="p-space-2 text-right">{t('Money In')}</th>
                <th className="p-space-2 text-right">{t('Money Out')}</th>
                <th className="p-space-2 text-right">{t('Net')}</th>
                <th className="p-space-2 text-right">{t('Running Net')}</th>
              </tr>
            </thead>
            <tbody>
              {report.cash_flow.map((row) => (
                <tr
                  className={`border-b border-rule ${row.is_estimate ? 'bg-surface-sunken' : ''}`}
                  key={row.month}
                >
                  <th className="sticky left-0 bg-surface p-space-2 font-normal">
                    {formatLocalizedDate(
                      new Date(`${row.month}T00:00:00.000Z`),
                      locale,
                      {
                        month: 'short',
                        year: 'numeric',
                        timeZone: 'UTC',
                      },
                    )}
                    {row.is_estimate ? ` · ${t('Estimate')}` : ''}
                  </th>
                  <td className="p-space-2 text-right">
                    {row.forecast_available
                      ? formatLocalizedCurrency(row.money_in_paise, locale)
                      : t('Not available')}
                  </td>
                  <td className="p-space-2 text-right">
                    {row.forecast_available
                      ? formatLocalizedCurrency(row.money_out_paise, locale)
                      : t('Not available')}
                  </td>
                  <td className="p-space-2 text-right">
                    {row.forecast_available
                      ? formatLocalizedCurrency(row.net_paise, locale)
                      : t('Not available')}
                  </td>
                  <td className="p-space-2 text-right">
                    {row.forecast_available
                      ? formatLocalizedCurrency(row.running_paise, locale)
                      : t('Not available')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
