// Show the P40.9 estimate-only major-repair forecast and manage its inputs.
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { ExpenseNav } from '@/modules/expense/components/nav';
import {
  EXPENSE_REPAIR_FORECAST_CATEGORY_LABELS,
  RepairForecastArchiveForm,
  RepairForecastFundForm,
  RepairForecastItemForm,
} from '@/modules/expense/components/repair-forecast';
import { getExpenseRepairForecast } from '@/modules/expense/server/repair-forecast-operations';
import Link from 'next/link';

export const metadata = {
  title: 'Repair Forecast | Accounts | Homeish',
  robots: { index: false, follow: false },
};

function estimate(value: bigint, locale: 'en' | 'hi') {
  return formatLocalizedCurrency(value, locale);
}

export default async function ExpenseRepairForecastPage({
  searchParams,
}: {
  searchParams: Promise<{ includeArchived?: string }>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const params = await searchParams;
  const includeArchived = params.includeArchived === 'true';
  const forecast = await getExpenseRepairForecast(includeArchived);
  const currentBalance = forecast.gap_fund_balance_paise ?? null;
  const cumulativeRows = forecast.years.reduce<
    { year: number; cumulative: bigint; gap: bigint | null }[]
  >((rows, year) => {
    const cumulative =
      (rows.at(-1)?.cumulative ?? BigInt(0)) + BigInt(year.total_paise);
    return [
      ...rows,
      {
        year: year.financial_year,
        cumulative,
        gap:
          currentBalance === null
            ? null
            : cumulative > BigInt(currentBalance)
              ? cumulative - BigInt(currentBalance)
              : BigInt(0),
      },
    ];
  }, []);

  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <header className="grid gap-space-2">
        <Link
          className="text-caption text-brand underline"
          href="/admin/expenses/funds"
        >
          {t('Back to Funds')}
        </Link>
        <h1 className="text-title font-semibold">{t('Repair Forecast')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            "Estimate the next ten financial years using each repair item's own cycle and inflation rate.",
          )}
        </p>
      </header>
      <ExpenseNav
        canManage={forecast.can_manage}
        current="funds"
        locale={locale}
      />
      <Banner title={t('Estimate Only')} tone="warning">
        {t(
          'This forecast creates no levy, bill, budget, fund allocation, work approval or Accounts entry.',
        )}
      </Banner>
      {!forecast.can_manage ? (
        <Banner title={t('View Only')} tone="info">
          {t(
            'Committee members can review the forecast but cannot change items or the gap fund.',
          )}
        </Banner>
      ) : null}

      <Card
        title={t('Repair Items')}
        description={t(
          'An unknown last-done year uses one manually entered next-due year.',
        )}
      >
        {forecast.items.length ? (
          <div className="grid gap-space-3">
            {forecast.items.map((item) => (
              <details
                className="rounded-md border border-rule p-space-3"
                key={item.id}
              >
                <summary className="min-h-12 cursor-pointer content-center">
                  <span className="font-semibold">{item.name}</span>
                  <span className="ml-space-2 text-caption text-ink-muted">
                    {t(EXPENSE_REPAIR_FORECAST_CATEGORY_LABELS[item.category])}
                    {item.overdue ? ` · ${t('Overdue')}` : ''}
                    {item.archived_at ? ` · ${t('Archived')}` : ''}
                    {item.project_id ? ` · ${t('Project started')}` : ''}
                  </span>
                </summary>
                <dl className="mt-space-3 grid gap-space-2 medium:grid-cols-3">
                  <div>
                    <dt className="text-caption text-ink-muted">
                      {t('Next Due')}
                    </dt>
                    <dd>{item.next_due_year}</dd>
                  </div>
                  <div>
                    <dt className="text-caption text-ink-muted">
                      {t("Today's Cost")}
                    </dt>
                    <dd>{estimate(BigInt(item.current_cost_paise), locale)}</dd>
                  </div>
                  <div>
                    <dt className="text-caption text-ink-muted">
                      {t('Inflation')}
                    </dt>
                    <dd>{item.inflation_bp / 100}%</dd>
                  </div>
                </dl>
                {item.notes ? (
                  <p className="mt-space-2 text-ink-muted">{item.notes}</p>
                ) : null}
                {item.archive_reason ? (
                  <p className="mt-space-2 text-caption text-ink-muted">
                    {t('Archived: {reason}', {
                      reason: item.archive_reason,
                    })}
                  </p>
                ) : null}
                {forecast.can_manage ? (
                  <div className="mt-space-4 grid gap-space-4 large:grid-cols-2">
                    {!item.archived_at ? (
                      <RepairForecastItemForm item={item} />
                    ) : null}
                    <RepairForecastArchiveForm item={item} />
                  </div>
                ) : null}
              </details>
            ))}
          </div>
        ) : (
          <p>{t('No repair items have been added.')}</p>
        )}
        {forecast.can_manage ? (
          <details className="mt-space-4 rounded-md border border-rule p-space-3">
            <summary className="min-h-12 cursor-pointer content-center">
              {t('Add Repair Item')}
            </summary>
            <div className="mt-space-3 max-w-[42rem]">
              <RepairForecastItemForm />
            </div>
          </details>
        ) : null}
        <Link
          className="mt-space-4 inline-block text-brand underline"
          href={
            includeArchived
              ? '/admin/expenses/funds/forecast'
              : '/admin/expenses/funds/forecast?includeArchived=true'
          }
        >
          {includeArchived
            ? t('Hide Archived Items')
            : t('Show Archived Items')}
        </Link>
      </Card>

      <Card
        title={t('Ten-year Estimate')}
        description={t(
          'Every figure is an estimate. Overdue items count in the current financial year and then repeat by cycle.',
        )}
      >
        <div
          className="max-w-full overflow-x-auto"
          role="region"
          aria-label={t('Ten-year repair forecast table')}
          tabIndex={0}
        >
          <table className="min-w-[68rem] border-collapse text-body">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-surface px-space-2 py-space-2 text-left">
                  {t('Estimate')}
                </th>
                {forecast.years.map((year) => (
                  <th
                    className="px-space-2 py-space-2 text-right"
                    key={year.financial_year}
                  >
                    {year.financial_year}-
                    {String(year.financial_year + 1).slice(-2)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {forecast.items
                .filter((item) => item.archived_at === null)
                .map((item) => (
                  <tr className="border-t border-rule" key={item.id}>
                    <th className="sticky left-0 z-10 bg-surface px-space-2 py-space-2 text-left font-normal">
                      {item.name}
                    </th>
                    {item.years.map((year) => (
                      <td
                        className="px-space-2 py-space-2 text-right tabular-nums"
                        key={year.financial_year}
                      >
                        {year.amount_paise
                          ? estimate(BigInt(year.amount_paise), locale)
                          : '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              <tr className="border-t border-rule-strong font-semibold">
                <th className="sticky left-0 z-10 bg-surface px-space-2 py-space-2 text-left">
                  {t('Year Total - Estimate')}
                </th>
                {forecast.years.map((year) => (
                  <td
                    className="px-space-2 py-space-2 text-right tabular-nums"
                    key={year.financial_year}
                  >
                    {estimate(BigInt(year.total_paise), locale)}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-rule">
                <th className="sticky left-0 z-10 bg-surface px-space-2 py-space-2 text-left">
                  {t('Cumulative Estimate')}
                </th>
                {cumulativeRows.map((row) => (
                  <td
                    className="px-space-2 py-space-2 text-right tabular-nums"
                    key={row.year}
                  >
                    {estimate(row.cumulative, locale)}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-rule">
                <th className="sticky left-0 z-10 bg-surface px-space-2 py-space-2 text-left">
                  {t('Estimated Gap')}
                </th>
                {cumulativeRows.map((row) => (
                  <td
                    className="px-space-2 py-space-2 text-right tabular-nums"
                    key={row.year}
                  >
                    {row.gap === null
                      ? t('Fund balance not available')
                      : estimate(row.gap, locale)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        title={t('Fund Gap')}
        description={
          forecast.fund_balance_available && currentBalance !== null
            ? t('Current recorded balance: {amount}', {
                amount: estimate(BigInt(currentBalance), locale),
              })
            : t('Fund balance not available')
        }
      >
        <p className="text-ink-muted">
          {t(
            'The recorded balance is not projected forward. It is compared only with the cumulative estimate.',
          )}
        </p>
        {forecast.can_manage ? (
          <RepairForecastFundForm forecast={forecast} />
        ) : null}
      </Card>
    </section>
  );
}
