// Render P41 five-financial-year income and expenditure comparisons.
import { Card } from '@/components/ui/data-display';
import { getExpenseMultiYear } from '@/modules/expense/server/book-read-operations';
import { incomeSourceLabel } from '@/modules/expense/server/export-format';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

export function StatementComparisonSection({
  comparison,
  locale,
}: {
  comparison: Awaited<ReturnType<typeof getExpenseMultiYear>>;
  locale: Locale;
}) {
  const t = (source: string) => translateMessage(locale, source);
  const money = (value: number) => formatLocalizedCurrency(value, locale);
  const percent = (value: number | null) =>
    value === null ? '—' : `${value.toFixed(2)}%`;
  const displayHead = (
    kind: 'receipt' | 'payment',
    label: string,
    translate: (source: string) => string,
  ) =>
    kind === 'receipt' ? translate(incomeSourceLabel(label)) : translate(label);
  const yearLabel = (value: string) => {
    const year = Number(value.slice(0, 4));
    return `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
  };
  return (
    <>
      <Card title={t('Five financial years')}>
        <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-max border-collapse">
            <thead>
              <tr>
                <th className="sticky left-0 border border-rule bg-surface p-space-3 text-left">
                  {t('Financial year')}
                </th>
                <th className="border border-rule p-space-3 text-left">
                  {t('Income')}
                </th>
                <th className="border border-rule p-space-3 text-left">
                  {t('Expenditure')}
                </th>
              </tr>
            </thead>
            <tbody>
              {comparison.years.map((year) => (
                <tr key={year.financial_year_start}>
                  <th className="sticky left-0 border border-rule bg-surface p-space-3 text-left">
                    {yearLabel(year.financial_year_start)}
                    {year.is_current ? ` · ${t('Year to date')}` : ''}
                    {!year.is_current && year.part_year
                      ? ` · ${t('Part year')}`
                      : ''}
                  </th>
                  <td className="border border-rule p-space-3 tabular-nums">
                    {year.not_available
                      ? t('Not available')
                      : money(year.income_paise)}
                  </td>
                  <td className="border border-rule p-space-3 tabular-nums">
                    {year.not_available
                      ? t('Not available')
                      : money(year.expense_paise)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-space-4 grid gap-space-3">
          {comparison.years.map((year) => (
            <details
              className="rounded-md border border-rule p-space-3"
              key={`heads-${year.financial_year_start}`}
            >
              <summary className="cursor-pointer font-semibold">
                {yearLabel(year.financial_year_start)} · {t('Heads')}
              </summary>
              {year.not_available ? (
                <p className="mt-space-2">{t('Not available')}</p>
              ) : (
                <ul className="mt-space-3 grid gap-space-2">
                  {year.heads.map((head) => (
                    <li
                      className="flex flex-wrap justify-between gap-space-3"
                      key={`${year.financial_year_start}-${head.kind}-${head.key}`}
                    >
                      <span>{displayHead(head.kind, head.label, t)}</span>
                      <span>
                        {money(head.amount_paise)} ·{' '}
                        {percent(head.change_percent)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </details>
          ))}
        </div>
      </Card>
    </>
  );
}
