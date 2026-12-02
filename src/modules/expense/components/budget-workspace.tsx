// Load and render the Society budget workspace from module-owned controls and data.
import { BudgetApprovedSection } from '@/modules/expense/components/budget-approved-section';
import { BudgetChangeHistory } from '@/modules/expense/components/budget-change-history';
import { BudgetDraftSection } from '@/modules/expense/components/budget-draft-section';
import { BudgetReportCards } from '@/modules/expense/components/budget-report-cards';
import { ExpenseNav } from '@/modules/expense/components/nav';
import {
  getExpenseBudget,
  getExpenseBudgetCopyPreview,
  getExpenseBudgetReport,
} from '@/modules/expense/server/budget-operations';
import { getExpenseWorkspace } from '@/modules/expense/server/book-read-operations';
import { formatLocalizedDate } from '@/core/i18n/format';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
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
          {t('Financial year')}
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
          {t('View year')}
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
        </>
      ) : null}{' '}
    </section>
  );
}
