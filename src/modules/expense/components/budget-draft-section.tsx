// Render P42.5 budget creation, copy preview and draft approval states.
import { StatusChip } from '@/components/ui/data-display';
import { Card } from '@/components/ui/record-display';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import {
  ExpenseBudgetApprovalForm,
  ExpenseBudgetDiscardForm,
} from '@/modules/expense/components/budget-approval-forms';
import { ExpenseBudgetDraftForm } from '@/modules/expense/components/budget-draft-controls';
import { BudgetPlan } from '@/modules/expense/components/budget-plan';
import {
  ExpenseBudget,
  ExpenseBudgetCopyPreview,
} from '@/modules/expense/schemas/budget-read-validation';

export function BudgetDraftSection({
  editingDraft,
  financialYear,
  locale,
  preview,
  workspace,
}: {
  editingDraft: boolean | ExpenseBudgetCopyPreview | null;
  financialYear: number;
  locale: Locale;
  preview: ExpenseBudgetCopyPreview | null;
  workspace: ExpenseBudget;
}) {
  const t = (source: string) => translateMessage(locale, source);
  return (
    <>
      {!workspace.budget && !editingDraft ? (
        <Card title={t('No Budget for This Year')}>
          {workspace.can_manage ? (
            <form
              className="grid gap-space-3 medium:max-w-[36rem]"
              method="get"
            >
              <input type="hidden" name="year" value={financialYear} />
              <label className="grid gap-space-1">
                {t('Start With')}
                <select
                  className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                  name="start"
                  defaultValue="blank"
                >
                  <option value="blank">{t('Blank Budget')}</option>
                  <option value="copy">{t('Copy Last Year’s Actuals')}</option>
                </select>
              </label>
              <label className="grid gap-space-1">
                {t('Change Copied Amounts by % (Optional)')}
                <input
                  className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                  name="copyPercent"
                  inputMode="decimal"
                  placeholder={t('For example 7.5 or -10')}
                />
              </label>
              <button
                className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
                type="submit"
              >
                {t('Start a Budget')}
              </button>
            </form>
          ) : (
            <p>{t('An administrator can start the budget.')}</p>
          )}
        </Card>
      ) : null}

      {preview ? (
        <Card
          title={t('Copy Preview')}
          description={t(
            'These are the previous financial year’s net actuals. Review every amount before saving.',
          )}
        >
          <BudgetPlan
            workspace={{
              ...workspace,
              current_plan: workspace.current_plan.map((head) => {
                const line = preview.lines.find(
                  (candidate) =>
                    candidate.category_id === head.category_id &&
                    candidate.income_type === head.income_type,
                );
                return {
                  ...head,
                  original_paise: line?.annual_paise ?? 0,
                  current_paise: line?.annual_paise ?? 0,
                };
              }),
            }}
            locale={locale}
          />
        </Card>
      ) : null}

      {editingDraft && (workspace.can_manage || workspace.budget) ? (
        <Card
          title={workspace.budget ? t('Draft Budget') : t('New Budget')}
          action={
            workspace.budget ? (
              <StatusChip status="expense_budget.draft" />
            ) : null
          }
        >
          {workspace.can_manage ? (
            <ExpenseBudgetDraftForm workspace={workspace} preview={preview} />
          ) : (
            <BudgetPlan workspace={workspace} locale={locale} />
          )}
        </Card>
      ) : null}

      {workspace.budget?.status === 'draft' && workspace.can_manage ? (
        <div className="grid gap-space-5 medium:grid-cols-2">
          <Card title={t('Approve Budget')}>
            <ExpenseBudgetApprovalForm workspace={workspace} />
          </Card>
          <Card title={t('Discard Draft')}>
            <ExpenseBudgetDiscardForm workspace={workspace} />
          </Card>
        </div>
      ) : null}
    </>
  );
}
