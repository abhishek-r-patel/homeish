// Load and render the Society budget workspace from module-owned controls and data.
import { StatusChip } from '@/components/ui/data-display';
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { ExpenseBudgetChangeForm } from '@/modules/expense/components/budget-approval-forms';
import { BudgetDraftSection } from '@/modules/expense/components/budget-draft-section';
import {
  ExpenseBudgetChangeVoidForm,
  ExpenseBudgetSettingsForm,
} from '@/modules/expense/components/budget-governance-forms';
import { BudgetPlan } from '@/modules/expense/components/budget-plan';
import { BudgetReportCards } from '@/modules/expense/components/budget-report-cards';
import { ScenarioComparison } from '@/modules/expense/components/scenario-comparison';
import { ExpenseNav } from '@/modules/expense/components/nav';
import { EXPENSE_BUDGET_MONTHS } from '@/modules/expense/schemas/budget-common-validation';
import { ExpenseBudget } from '@/modules/expense/schemas/budget-read-validation';
import { getExpenseWorkspace } from '@/modules/expense/server/book-read-operations';
import {
  getExpenseBudget,
  getExpenseBudgetCopyPreview,
  getExpenseBudgetReport,
} from '@/modules/expense/server/budget-operations';
import { getMaintenanceScenarios } from '@/modules/expense/server/scenario-operations';
import { z } from 'zod';

function financialYearFrom(today: string) {
  const year = Number(today.slice(0, 4));
  return today.slice(5, 7) >= '04' ? year : year - 1;
}

export async function ExpenseBudgetWorkspace({
  searchParams,
}: {
  searchParams: Promise<{
    year?: string;
    start?: string;
    copyPercent?: string;
    asOf?: string;
  }>;
}) {
  const [locale, expense] = await Promise.all([
    getRequestLocale(),
    getExpenseWorkspace(),
  ]);
  const search = await searchParams;
  const defaultYear = financialYearFrom(expense.today);
  const parsedYear = Number(search.year);
  const financialYear =
    Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100
      ? parsedYear
      : defaultYear;
  const workspace = await getExpenseBudget(financialYear);
  const preview =
    search.start === 'copy' && !workspace.budget
      ? await getExpenseBudgetCopyPreview({
          financialYear,
          percent: search.copyPercent ?? '0',
        })
      : null;
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const yearOptions = Array.from(
    { length: 8 },
    (_, index) => defaultYear - 5 + index,
  );
  const approvedOn = workspace.budget?.approved_on
    ? formatLocalizedDate(
        new Date(`${workspace.budget.approved_on}T00:00:00.000Z`),
        locale,
        { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' },
      )
    : null;
  const editingDraft =
    workspace.budget?.status === 'draft' || search.start === 'blank' || preview;
  const currentFinancialYear = financialYearFrom(expense.today);
  const parsedAsOf = z.iso.date().safeParse(search.asOf);
  const defaultAsOf =
    financialYear < currentFinancialYear
      ? `${financialYear + 1}-03-31`
      : expense.today;
  const reportAsOf =
    parsedAsOf.success &&
    parsedAsOf.data >= `${financialYear}-04-01` &&
    parsedAsOf.data <= `${financialYear + 1}-03-31` &&
    parsedAsOf.data <= expense.today
      ? parsedAsOf.data
      : defaultAsOf;
  const report =
    workspace.budget?.status === 'approved' &&
    financialYear <= currentFinancialYear
      ? await getExpenseBudgetReport({ financialYear, asOf: reportAsOf })
      : null;
  const scenarios =
    workspace.budget?.status === 'approved'
      ? await getMaintenanceScenarios(financialYear)
      : null;
  const budgetExport = new URLSearchParams({
    report: 'budget',
    financialYear: String(financialYear),
    asOf: reportAsOf,
  });

  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <h1 className="text-title font-semibold">{t('Budget')}</h1>
      <ExpenseNav
        current="budget"
        canManage={workspace.can_manage}
        locale={locale}
      />
      <p className="text-caption text-ink-muted">
        {t(
          'A budget is a plan only. It does not post money, allocate funds, approve spending or block an Accounts entry.',
        )}
      </p>
      <form
        className="flex min-w-0 flex-wrap items-end gap-space-3"
        method="get"
      >
        <label className="grid gap-space-1">
          {t('Financial Year')}
          <select
            className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
            name="year"
            defaultValue={financialYear}
          >
            {yearOptions.map((year) => (
              <option key={year} value={year}>
                {year}–{year + 1}
              </option>
            ))}
          </select>
        </label>
        <button
          className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
          type="submit"
        >
          {t('View Year')}
        </button>
      </form>
      <BudgetDraftSection
        editingDraft={editingDraft}
        financialYear={financialYear}
        locale={locale}
        preview={preview}
        workspace={workspace}
      />
      {workspace.budget?.status === 'approved' ? (
        <>
          <BudgetApprovedSection
            approvedOn={approvedOn}
            locale={locale}
            workspace={workspace}
          />
          {report ? (
            <BudgetReportCards
              budgetExport={budgetExport.toString()}
              currentFinancialYear={currentFinancialYear}
              expenseToday={expense.today}
              financialYear={financialYear}
              locale={locale}
              report={report}
            />
          ) : null}
          <BudgetChangeHistory locale={locale} workspace={workspace} />
          {scenarios ? (
            <ScenarioComparison workspace={workspace} comparison={scenarios} />
          ) : (
            <Banner tone="info">
              {t(
                'Enable Billing to compare maintenance rates. The approved budget is unchanged.',
              )}
            </Banner>
          )}
        </>
      ) : null}{' '}
    </section>
  );
}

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
        title={t('Approved Budget')}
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
        <Card title={t('Record a Change')}>
          <ExpenseBudgetChangeForm workspace={workspace} />
        </Card>
      ) : null}
    </>
  );
}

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
        <Card title={t('Budget Settings')}>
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
                      <summary className="min-h-12 cursor-pointer content-center">
                        {t('Cancel Change')}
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
