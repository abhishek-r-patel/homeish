// Load the P40 fund data and compose the module-owned screen sections.
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { FundActivitySection } from '@/modules/expense/components/fund-activity-section';
import { FundAllocationRecordsSection } from '@/modules/expense/components/fund-allocation-records-section';
import { localizedFundDate } from '@/modules/expense/components/fund-display';
import { FundInvestmentSection } from '@/modules/expense/components/fund-investment-section';
import { FundReportSection } from '@/modules/expense/components/fund-report-section';
import type {
  ExpenseFundWorks,
  ExpenseFunds,
} from '@/modules/expense/components/fund-section-types';
import { FundSetupSection } from '@/modules/expense/components/fund-setup-section';
import {
  ExpenseFundWorkForm,
  ExpenseFundWorkLinkForm,
} from '@/modules/expense/components/fund-work-forms';
import { ExpenseNav } from '@/modules/expense/components/nav';
import { expenseRangeOrDefault } from '@/modules/expense/schemas/book-read-validation';
import { EXPENSE_FUND_WARNING } from '@/modules/expense/schemas/fund-input-validation';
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
        <h1 className="text-title font-semibold">{t('Society Funds')}</h1>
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
      <Banner title={t('Manual Fund Tracking')} tone="warning">
        <p>{t(EXPENSE_FUND_WARNING)}</p>
        <p className="mt-space-2">
          {t(
            'Follow applicable society rules and obtain professional review where needed before relying on these records.',
          )}
        </p>
      </Banner>
      {!workspace.can_manage ? (
        <Banner title={t('View Only')} tone="info">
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

export function FundWorkSection({
  locale,
  works,
  workspace,
}: {
  locale: Locale;
  works: ExpenseFundWorks;
  workspace: ExpenseFunds;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      <Card
        title={t('Sanctioned Work')}
        description={t(
          'Actual utilization comes only from linked posted Accounts expenses. This register does not approve or post work.',
        )}
      >
        {works.works.length ? (
          <ul className="grid gap-space-3">
            {works.works.map((work) => (
              <li
                key={work.id}
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
              >
                <p className="text-body-strong">
                  {work.title} · {work.fund_name}
                </p>
                <p>
                  {formatLocalizedCurrency(
                    work.sanctioned_amount_paise,
                    locale,
                  )}{' '}
                  · {localizedFundDate(work.sanctioned_on, locale)}
                  {work.valid_until
                    ? ` · ${t('Valid until {date}', {
                        date: localizedFundDate(work.valid_until, locale),
                      })}`
                    : ''}
                </p>
                <p className="text-caption text-ink-muted">
                  {work.resolution_title_snapshot ??
                    work.external_reference ??
                    t('Authority reference unavailable')}
                </p>
                <p>
                  {t('Utilized {amount}', {
                    amount: formatLocalizedCurrency(
                      work.utilized_paise,
                      locale,
                    ),
                  })}
                </p>
                {work.authority_status !== 'current' &&
                work.authority_status !== 'external' ? (
                  <p className="text-caption text-warning">
                    {t(
                      work.authority_status === 'changed'
                        ? 'The meeting resolution changed after this work was linked.'
                        : work.authority_status === 'meeting_unavailable'
                          ? 'The meeting module is unavailable; the linked source cannot be checked.'
                          : 'The linked meeting resolution is no longer available.',
                    )}
                  </p>
                ) : null}
                {work.expired ? (
                  <p className="text-caption text-warning">
                    {t('Validity ended. This warning does not block Accounts.')}
                  </p>
                ) : null}
                {work.overrun ? (
                  <p className="text-caption text-danger">
                    {t('Linked utilization exceeds the sanctioned amount.')}
                  </p>
                ) : null}
                {works.can_manage ? (
                  <>
                    <details>
                      <summary className="min-h-12 cursor-pointer content-center">
                        {t('Edit Sanctioned Work')}
                      </summary>
                      <div className="mt-space-3">
                        <ExpenseFundWorkForm
                          key={work.updated_at}
                          funds={workspace.funds}
                          resolutions={works.resolutions}
                          today={workspace.today}
                          work={work}
                        />
                      </div>
                    </details>
                    <details>
                      <summary className="min-h-12 cursor-pointer content-center">
                        {t('Link Accounts Expense')}
                      </summary>
                      <div className="mt-space-3">
                        <ExpenseFundWorkLinkForm
                          work={work}
                          expenses={works.eligible_expenses}
                        />
                      </div>
                    </details>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('No sanctioned work recorded yet.')}</p>
        )}
        {works.can_manage ? (
          <details className="mt-space-3 rounded-md border border-rule p-space-3">
            <summary className="min-h-12 cursor-pointer content-center">
              {t('Add Sanctioned Work')}
            </summary>
            <div className="mt-space-3">
              <ExpenseFundWorkForm
                funds={workspace.funds}
                resolutions={works.resolutions}
                today={workspace.today}
              />
            </div>
          </details>
        ) : null}
      </Card>
    </>
  );
}
