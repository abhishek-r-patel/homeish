// Load the P40 fund data and compose the module-owned screen sections.
import { Banner } from '@/components/ui/feedback';
import { FundActivitySection } from '@/modules/expense/components/fund-activity-section';
import { FundAllocationRecordsSection } from '@/modules/expense/components/fund-allocation-records-section';
import { FundInvestmentSection } from '@/modules/expense/components/fund-investment-section';
import { FundReportSection } from '@/modules/expense/components/fund-report-section';
import { FundSetupSection } from '@/modules/expense/components/fund-setup-section';
import { FundWorkSection } from '@/modules/expense/components/fund-work-section';
import { ExpenseNav } from '@/modules/expense/components/nav';
import {
  getExpenseBillingCollectionSuggestions,
  getExpenseFundActivity,
  getExpenseFundBillingMappings,
  getExpenseFunds,
  getExpenseWorkspace,
} from '@/modules/expense/server/book-read-operations';
import {
  getExpenseFixedDeposits,
  getExpenseFundCorpus,
  getExpenseFundInterestRecords,
  getExpenseFundTransfers,
  getExpenseFundWorks,
} from '@/modules/expense/server/fund-ledger-operations';
import {
  getExpenseFundReconciliation,
  getExpenseFundReport,
} from '@/modules/expense/server/fund-report-operations';
import { expenseRangeOrDefault } from '@/modules/expense/schemas/book-read-validation';
import { EXPENSE_FUND_WARNING } from '@/modules/expense/schemas/fund-input-validation';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';
function pageNumber(value: string | undefined) {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export async function ExpenseFundsWorkspace({
  searchParams,
}: {
  searchParams: Promise<{
    cutover?: string;
    allocationPage?: string;
    reportFrom?: string;
    reportTo?: string;
    reconciliationMonth?: string;
  }>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const search = await searchParams;
  const allocationPage = pageNumber(search.allocationPage);
  const [
    workspace,
    activity,
    fixedDeposits,
    interestRecords,
    fundTransfers,
    billingMappings,
    billingSuggestions,
    corpus,
    works,
    accountsWorkspace,
  ] = await Promise.all([
    getExpenseFunds(search.cutover),
    getExpenseFundActivity(allocationPage),
    getExpenseFixedDeposits(),
    getExpenseFundInterestRecords(),
    getExpenseFundTransfers(),
    getExpenseFundBillingMappings(),
    getExpenseBillingCollectionSuggestions(),
    getExpenseFundCorpus(),
    getExpenseFundWorks(),
    getExpenseWorkspace(),
  ]);
  const opening = workspace.opening;
  const reportRange = expenseRangeOrDefault(
    { from: search.reportFrom, to: search.reportTo },
    workspace.today,
  );
  const fundReport = opening ? await getExpenseFundReport(reportRange) : null;
  const reconciliationMonth = search.reconciliationMonth?.match(/^\d{4}-\d{2}$/)
    ? `${search.reconciliationMonth}-01`
    : search.reconciliationMonth?.match(/^\d{4}-\d{2}-01$/)
      ? search.reconciliationMonth
      : `${reportRange.to.slice(0, 7)}-01`;
  const reconciliation = opening
    ? await getExpenseFundReconciliation(reconciliationMonth)
    : null;
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Society funds')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Allocate the existing Accounts total into named funds without moving or creating money.',
          )}
        </p>
      </header>
      <ExpenseNav
        current="funds"
        canManage={workspace.can_manage}
        locale={locale}
      />
      <Banner title={t('Manual fund tracking')} tone="warning">
        <p>{t(EXPENSE_FUND_WARNING)}</p>
        <p className="mt-space-2">
          {t(
            'Follow applicable society rules and obtain professional review where needed before relying on these records.',
          )}
        </p>
      </Banner>
      {!workspace.can_manage ? (
        <Banner title={t('View only')} tone="info">
          {t(
            'Committee members can review fund records but cannot change them.',
          )}
        </Banner>
      ) : null}
      <FundSetupSection locale={locale} workspace={workspace} />
      {fundReport ? (
        <FundReportSection
          cutover={search.cutover}
          fundReport={fundReport}
          locale={locale}
          reconciliation={reconciliation}
          reportRange={reportRange}
          workspace={workspace}
        />
      ) : null}
      <FundInvestmentSection
        accountsWorkspace={accountsWorkspace}
        fixedDeposits={fixedDeposits}
        interestRecords={interestRecords}
        locale={locale}
        workspace={workspace}
      />
      <FundAllocationRecordsSection
        corpus={corpus}
        fundTransfers={fundTransfers}
        locale={locale}
        workspace={workspace}
      />
      <FundWorkSection locale={locale} works={works} workspace={workspace} />
      {workspace.opening ? (
        <FundActivitySection
          activity={activity}
          allocationPage={allocationPage}
          billingMappings={billingMappings}
          billingSuggestions={billingSuggestions}
          cutover={search.cutover}
          locale={locale}
          workspace={workspace}
        />
      ) : null}{' '}
    </section>
  );
}
