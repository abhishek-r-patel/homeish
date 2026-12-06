// Render the current P42.5 budget heads as a compact comparison table.
import { ExpenseBudget } from '@/modules/expense/schemas/budget-read-validation';
import type { Locale } from '@/core/i18n/locale';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import { translateMessage } from '@/core/i18n/messages';

function BudgetPlanGroup({
  kind,
  locale,
  rows,
}: {
  kind: 'income' | 'spending';
  locale: Locale;
  rows: ExpenseBudget['current_plan'];
}) {
  const t = (source: string) => translateMessage(locale, source);
  return (
    <>
      <tr>
        <th className="bg-surface-sunken p-space-3 font-semibold" colSpan={4}>
          {t(kind === 'income' ? 'Money In' : 'Spending')}
        </th>
      </tr>
      {rows.map((row) => (
        <tr
          className="border-b border-rule"
          key={row.category_id ?? row.income_type}
        >
          <th className="sticky left-0 bg-surface p-space-3 font-normal">
            {row.name}
          </th>
          <td className="p-space-3 text-right tabular-nums">
            {formatLocalizedCurrency(row.original_paise, locale)}
          </td>
          <td className="p-space-3 text-right tabular-nums">
            {formatLocalizedCurrency(row.changes_paise, locale)}
          </td>
          <td className="p-space-3 text-right font-semibold tabular-nums">
            {formatLocalizedCurrency(row.current_paise, locale)}
          </td>
        </tr>
      ))}
    </>
  );
}

export function BudgetPlan({
  workspace,
  locale,
}: {
  workspace: ExpenseBudget;
  locale: Locale;
}) {
  const t = (source: string) => translateMessage(locale, source);
  return (
    <div className="overflow-x-auto">
      <table className="min-w-[48rem] w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-rule">
            <th className="sticky left-0 bg-surface p-space-3">{t('Head')}</th>
            <th className="p-space-3 text-right">{t('Original')}</th>
            <th className="p-space-3 text-right">{t('Changes')}</th>
            <th className="p-space-3 text-right">{t('Current')}</th>
          </tr>
        </thead>
        <tbody>
          {(['income', 'spending'] as const).map((kind) => (
            <BudgetPlanGroup
              key={kind}
              kind={kind}
              locale={locale}
              rows={workspace.current_plan.filter((row) => row.kind === kind)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
