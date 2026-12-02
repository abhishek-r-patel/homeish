// Render P42.5 approved-plan totals and record-change access.
import { Card, StatusChip } from '@/components/ui/data-display';
import { ExpenseBudgetChangeForm } from '@/modules/expense/components/budget-approval-forms';
import { BudgetPlan } from '@/modules/expense/components/budget-plan';
import { ExpenseBudget } from '@/modules/expense/schemas/budget-read-validation';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

export function BudgetApprovedSection({
  approvedOn,
  locale,
  workspace,
}: {
  approvedOn: string | null;
  locale: Locale;
  workspace: ExpenseBudget;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      <Card
        title={t('Approved budget')}
        action={<StatusChip status="expense_budget.approved" />}
        description={
          approvedOn
            ? t('Approved by {body} on {date}.', {
                body:
                  workspace.budget?.approved_body === 'general_body'
                    ? t('General body')
                    : t('Committee'),
                date: approvedOn,
              })
            : undefined
        }
      >
        <BudgetPlan workspace={workspace} locale={locale} />
        <p className="mt-space-3 text-caption text-ink-muted">
          {t(
            'Original figures are locked. Use a recorded change for a correction or new allocation.',
          )}
        </p>
      </Card>
      {workspace.can_manage ? (
        <Card title={t('Record a change')}>
          <ExpenseBudgetChangeForm workspace={workspace} />
        </Card>
      ) : null}
    </>
  );
}
