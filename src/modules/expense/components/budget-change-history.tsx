// Render P42.5 budget settings and permanent change history.
import { Card } from '@/components/ui/data-display';
import { ExpenseBudgetChangeVoidForm } from '@/modules/expense/components/budget-governance-forms';
import { ExpenseBudgetSettingsForm } from '@/modules/expense/components/budget-governance-forms';
import { EXPENSE_BUDGET_MONTHS } from '@/modules/expense/schemas/budget-common-validation';
import { ExpenseBudget } from '@/modules/expense/schemas/budget-read-validation';
import type { Locale } from '@/core/i18n/locale';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import { translateMessage } from '@/core/i18n/messages';

export function BudgetChangeHistory({
  locale,
  workspace,
}: {
  locale: Locale;
  workspace: ExpenseBudget & {
    settingsAccess?: Readonly<Record<string, boolean>>;
  };
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const canEditSettings =
    workspace.can_manage &&
    workspace.settingsAccess &&
    Object.entries(workspace.settingsAccess).some(
      ([key, allowed]) =>
        allowed &&
        ['budget_forecast_method', 'budget_resident_summary'].includes(key),
    );
  return (
    <>
      {canEditSettings ? (
        <Card title={t('Budget settings')}>
          <ExpenseBudgetSettingsForm workspace={workspace} />
        </Card>
      ) : null}
      <Card title={t('Changes')}>
        {workspace.changes.length ? (
          <ul className="grid gap-space-3">
            {workspace.changes.map((change) => (
              <li
                className={`rounded-md border border-rule p-space-3 ${
                  change.voided_at ? 'bg-surface-sunken' : ''
                }`}
                key={change.id}
              >
                <div className="grid gap-space-2 medium:grid-cols-[minmax(0,1fr)_auto]">
                  <div>
                    <p
                      className={
                        change.voided_at ? 'line-through' : 'font-semibold'
                      }
                    >
                      {change.name} ·{' '}
                      {t(
                        change.direction === 'increase'
                          ? 'Increase'
                          : 'Decrease',
                      )}{' '}
                      · {formatLocalizedCurrency(change.amount_paise, locale)}
                    </p>
                    <p className="text-caption text-ink-muted">
                      {t('From')}{' '}
                      {t(EXPENSE_BUDGET_MONTHS[change.effective_month - 1])} ·{' '}
                      {change.reason}
                    </p>
                    {change.voided_at ? (
                      <p className="text-caption text-ink-muted">
                        {t('Cancelled')}: {change.void_reason}
                      </p>
                    ) : null}
                  </div>
                  {!change.voided_at && workspace.can_manage ? (
                    <details className="min-w-0">
                      <summary className="cursor-pointer">
                        {t('Cancel change')}
                      </summary>
                      <ExpenseBudgetChangeVoidForm
                        workspace={workspace}
                        changeId={change.id}
                      />
                    </details>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('No changes have been recorded.')}</p>
        )}
      </Card>
    </>
  );
}
