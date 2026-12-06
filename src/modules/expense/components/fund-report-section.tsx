// Render P40 fund totals, source movements and reconciliation evidence.
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import {
  fundFieldClass,
  localizedFundDate,
} from '@/modules/expense/components/fund-display';
import { ExpenseFundReconciliation } from '@/modules/expense/components/fund-reconciliation';
import type {
  ExpenseFundReconciliationData,
  ExpenseFundReport,
  ExpenseFunds,
} from '@/modules/expense/components/fund-section-types';

export function FundReportSection({
  cutover,
  locale,
  fundReport,
  reconciliation,
  reportRange,
  workspace,
}: {
  cutover?: string;
  locale: Locale;
  fundReport: ExpenseFundReport;
  reconciliation: ExpenseFundReconciliationData | null;
  reportRange: { from: string; to: string };
  workspace: ExpenseFunds;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      {fundReport ? (
        <Card
          title={t('Fund Report')}
          description={t(
            'Review monthly movements, source reconciliation and optional fund targets.',
          )}
        >
          <form method="get" className="grid gap-space-3 medium:grid-cols-3">
            {cutover ? (
              <input type="hidden" name="cutover" value={cutover} />
            ) : null}
            <label className="grid gap-space-1">
              {t('From')}
              <input
                type="date"
                name="reportFrom"
                defaultValue={reportRange.from}
                className={fundFieldClass}
              />
            </label>
            <label className="grid gap-space-1">
              {t('To')}
              <input
                type="date"
                name="reportTo"
                defaultValue={reportRange.to}
                className={fundFieldClass}
              />
            </label>
            <button
              type="submit"
              className="min-h-12 self-end rounded-md border border-rule-strong"
            >
              {t('Show Fund Report')}
            </button>
          </form>
          <div className="mt-space-4 grid gap-space-3 medium:grid-cols-3">
            <div className="rounded-md border border-rule p-space-3">
              <p className="text-caption text-ink-muted">
                {t('Accounts total')}
              </p>
              <p className="font-semibold">
                {formatLocalizedCurrency(
                  fundReport.accounts_total_paise,
                  locale,
                )}
              </p>
            </div>
            <div className="rounded-md border border-rule p-space-3">
              <p className="text-caption text-ink-muted">{t('Named funds')}</p>
              <p className="font-semibold">
                {formatLocalizedCurrency(
                  fundReport.named_funds_total_paise,
                  locale,
                )}
              </p>
            </div>
            <div className="rounded-md border border-rule p-space-3">
              <p className="text-caption text-ink-muted">{t('Unallocated')}</p>
              <p className="font-semibold">
                {formatLocalizedCurrency(fundReport.unallocated_paise, locale)}
              </p>
            </div>
          </div>
          {fundReport.missing_data ? (
            <div className="mt-space-3">
              <Banner
                title={t('Some Fixed-deposit Data Is Unknown')}
                tone="warning"
              >
                {t(
                  'Missing figures stay unknown; they are not reported as zero.',
                )}
              </Banner>
            </div>
          ) : null}
          <div className="mt-space-4 overflow-x-auto">
            <table className="w-full min-w-max border-collapse text-left">
              <thead>
                <tr className="border-b border-rule">
                  <th className="p-space-2">{t('Fund')}</th>
                  <th className="p-space-2">{t('Month')}</th>
                  <th className="p-space-2">{t('Entry In')}</th>
                  <th className="p-space-2">{t('Entry Out')}</th>
                  <th className="p-space-2">{t('Transfer Net')}</th>
                  <th className="p-space-2">{t('Balance at Report End')}</th>
                </tr>
              </thead>
              <tbody>
                {fundReport.funds.flatMap((fund) =>
                  fund.months.map((month) => (
                    <tr
                      key={`${fund.fund_id}:${month.month}`}
                      className="border-b border-rule"
                    >
                      <td className="p-space-2">{fund.fund_name}</td>
                      <td className="p-space-2">
                        {localizedFundDate(month.month, locale)}
                      </td>
                      <td className="p-space-2">
                        {formatLocalizedCurrency(month.entry_in_paise, locale)}
                      </td>
                      <td className="p-space-2">
                        {formatLocalizedCurrency(month.entry_out_paise, locale)}
                      </td>
                      <td className="p-space-2">
                        {formatLocalizedCurrency(
                          month.transfer_in_paise - month.transfer_out_paise,
                          locale,
                        )}
                      </td>
                      <td className="p-space-2 font-semibold">
                        {formatLocalizedCurrency(fund.balance_paise, locale)}
                      </td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
          {fundReport.unreconciled_deposits.length ? (
            <div className="mt-space-4">
              <h3 className="font-semibold">{t('Unreconciled Deposits')}</h3>
              <ul className="mt-space-2 grid gap-space-2">
                {fundReport.unreconciled_deposits.map((deposit) => (
                  <li
                    key={deposit.deposit_id}
                    className="rounded-md border border-rule p-space-3"
                  >
                    {deposit.bank_name} · {deposit.fund_name} ·{' '}
                    {deposit.account_balance_paise === null
                      ? t('Account balance unknown')
                      : formatLocalizedCurrency(
                          deposit.account_balance_paise,
                          locale,
                        )}
                    {' · '}
                    {deposit.principal_paise === null
                      ? t('Confirmed principal unknown')
                      : formatLocalizedCurrency(
                          deposit.principal_paise,
                          locale,
                        )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {reconciliation ? (
            <div className="mt-space-5 border-t border-rule pt-space-5">
              <form
                method="get"
                className="mb-space-4 flex flex-wrap items-end gap-space-3"
              >
                <input
                  type="hidden"
                  name="reportFrom"
                  value={reportRange.from}
                />
                <input type="hidden" name="reportTo" value={reportRange.to} />
                <label className="grid gap-space-1">
                  {t('Reconciliation Month')}
                  <input
                    type="month"
                    name="reconciliationMonth"
                    defaultValue={reconciliation.month.slice(0, 7)}
                    max={workspace.today.slice(0, 7)}
                    className={fundFieldClass}
                  />
                </label>
                <button
                  type="submit"
                  className="min-h-12 rounded-md border border-rule-strong px-space-4"
                >
                  {t('Show Reconciliation')}
                </button>
              </form>
              <ExpenseFundReconciliation
                canManage={workspace.can_manage}
                locale={locale}
                report={reconciliation}
              />
              {workspace.can_manage ? (
                <a
                  className="mt-space-4 inline-block text-brand underline"
                  href={`/api/expense/export?report=fund_reconciliation&month=${reconciliation.month}&format=csv`}
                >
                  {t('Download Reconciliation CSV')}
                </a>
              ) : null}
            </div>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
