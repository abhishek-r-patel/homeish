// Render P40 fixed-deposit, interest and TDS registers.
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import {
  ExpenseFixedDepositForm,
  ExpenseFundInterestForm,
} from '@/modules/expense/components/fund-deposit-forms';
import { localizedFundDate } from '@/modules/expense/components/fund-display';
import type {
  ExpenseAccountsWorkspace,
  ExpenseFixedDeposits,
  ExpenseFundInterest,
  ExpenseFunds,
} from '@/modules/expense/components/fund-section-types';

export function FundInvestmentSection({
  accountsWorkspace,
  fixedDeposits,
  interestRecords,
  locale,
  workspace,
}: {
  accountsWorkspace: ExpenseAccountsWorkspace;
  fixedDeposits: ExpenseFixedDeposits;
  interestRecords: ExpenseFundInterest;
  locale: Locale;
  workspace: ExpenseFunds;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      <Card
        title={t('Fixed Deposits')}
        description={t(
          'Store bank-confirmed terms. These register figures never add to Accounts totals.',
        )}
      >
        {fixedDeposits.deposits.some(
          (deposit) => deposit.maturity_follow_up,
        ) ? (
          <Banner title={t('Maturity Follow-up')} tone="warning">
            <ul className="list-disc pl-space-5">
              {fixedDeposits.deposits
                .filter((deposit) => deposit.maturity_follow_up)
                .map((deposit) => (
                  <li key={deposit.id}>
                    {deposit.bank_name}:{' '}
                    {deposit.days_to_maturity < 0
                      ? t('Past maturity by {days} days', {
                          days: Math.abs(deposit.days_to_maturity),
                        })
                      : deposit.days_to_maturity === 0
                        ? t('Matures today')
                        : t('Matures in {days} days', {
                            days: deposit.days_to_maturity,
                          })}
                  </li>
                ))}
            </ul>
          </Banner>
        ) : (
          <p className="text-caption text-ink-muted">
            {t(
              'No fixed deposit needs maturity follow-up in the next 30 days.',
            )}
          </p>
        )}
        {fixedDeposits.deposits.length ? (
          <ul className="grid gap-space-3">
            {fixedDeposits.deposits.map((deposit) => (
              <li
                key={deposit.id}
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
              >
                <p className="text-body-strong">
                  {deposit.bank_name} · {deposit.fund_name}
                </p>
                {deposit.reference ? (
                  <p className="text-caption text-ink-muted">
                    {t('Reference')} {deposit.reference}
                  </p>
                ) : null}
                <p>
                  {localizedFundDate(deposit.deposit_on, locale)} ·{' '}
                  {t('Matures {date}', {
                    date: localizedFundDate(deposit.maturity_on, locale),
                  })}
                </p>
                <p>
                  {deposit.principal_paise === null
                    ? t('Confirmed principal unavailable')
                    : formatLocalizedCurrency(deposit.principal_paise, locale)}
                  {deposit.quoted_rate === null
                    ? ` · ${t('Rate unavailable')}`
                    : ` · ${deposit.quoted_rate}%`}
                </p>
                <p className="text-caption text-ink-muted">
                  {t(
                    deposit.reconciliation_status === 'not_reconciled'
                      ? 'Not reconciled: choose a deposit account'
                      : deposit.reconciliation_status === 'principal_unknown'
                        ? 'Principal unknown: comparison unavailable'
                        : deposit.reconciliation_status === 'matched'
                          ? 'Matched to the linked Accounts deposit balance'
                          : 'Difference from the linked Accounts deposit balance',
                  )}
                </p>
                {deposit.account_id &&
                deposit.account_balance_paise !== null ? (
                  <p className="text-caption text-ink-muted">
                    {t('{account} balance: {amount}', {
                      account: deposit.account_name ?? t('Deposit account'),
                      amount: formatLocalizedCurrency(
                        deposit.account_balance_paise,
                        locale,
                      ),
                    })}
                  </p>
                ) : null}
                {fixedDeposits.can_manage ? (
                  <>
                    <details>
                      <summary className="min-h-12 cursor-pointer content-center">
                        {t('Edit Fixed Deposit')}
                      </summary>
                      <div className="mt-space-3">
                        <ExpenseFixedDepositForm
                          key={deposit.updated_at}
                          funds={workspace.funds}
                          accounts={accountsWorkspace.accounts}
                          today={workspace.today}
                          deposit={deposit}
                        />
                      </div>
                    </details>
                    <details>
                      <summary className="min-h-12 cursor-pointer content-center">
                        {t('Record Renewal')}
                      </summary>
                      <div className="mt-space-3">
                        <ExpenseFixedDepositForm
                          key={`renewal:${deposit.id}`}
                          funds={workspace.funds}
                          accounts={accountsWorkspace.accounts}
                          today={workspace.today}
                          predecessor={deposit}
                        />
                      </div>
                    </details>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('No fixed deposits recorded.')}</p>
        )}
        {fixedDeposits.can_manage ? (
          <details className="mt-space-3 rounded-md border border-rule p-space-3">
            <summary className="min-h-12 cursor-pointer content-center">
              {t('Add Fixed Deposit')}
            </summary>
            <div className="mt-space-3">
              <ExpenseFixedDepositForm
                funds={workspace.funds}
                accounts={accountsWorkspace.accounts}
                today={workspace.today}
              />
            </div>
          </details>
        ) : null}
      </Card>
      <Card
        title={t('Interest and TDS')}
        description={t(
          'Bank figures are recorded separately from Accounts interest. Nothing is posted automatically.',
        )}
      >
        {interestRecords.records.length ? (
          <ul className="grid gap-space-3">
            {interestRecords.records.map((record) => (
              <li
                key={record.id}
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
              >
                <p className="text-body-strong">
                  {record.source_label} · {record.fund_name}
                </p>
                <p className="text-caption text-ink-muted">
                  {localizedFundDate(record.period_from, locale)} –{' '}
                  {localizedFundDate(record.period_to, locale)}
                </p>
                <p>
                  {t('Gross')}{' '}
                  {record.gross_interest_paise === null
                    ? t('Unknown')
                    : formatLocalizedCurrency(
                        record.gross_interest_paise,
                        locale,
                      )}{' '}
                  · {t('TDS')}{' '}
                  {record.tax_withheld_paise === null
                    ? t('Unknown')
                    : formatLocalizedCurrency(
                        record.tax_withheld_paise,
                        locale,
                      )}{' '}
                  · {t('Net')}{' '}
                  {record.net_interest_paise === null
                    ? t('Unknown')
                    : formatLocalizedCurrency(
                        record.net_interest_paise,
                        locale,
                      )}
                </p>
                {record.credit_difference_paise === null ? (
                  <p className="text-caption text-warning">
                    {t(
                      'Link Accounts interest to compare the actual credit. Missing data is not zero.',
                    )}
                  </p>
                ) : (
                  <p className="text-caption text-ink-muted">
                    {t('Accounts credit difference: {amount}', {
                      amount: formatLocalizedCurrency(
                        record.credit_difference_paise,
                        locale,
                      ),
                    })}
                  </p>
                )}
                {record.annualised_yield_percent === null ? (
                  <p className="text-caption text-ink-muted">
                    {t('Annualised yield unavailable from the known inputs.')}
                  </p>
                ) : (
                  <p className="text-caption text-ink-muted">
                    {t('Estimated annualised yield: {percent}%', {
                      percent: record.annualised_yield_percent.toFixed(2),
                    })}
                  </p>
                )}
                {record.note ? <p>{record.note}</p> : null}
                {interestRecords.can_manage ? (
                  <details>
                    <summary className="min-h-12 cursor-pointer content-center">
                      {t('Edit Interest Record')}
                    </summary>
                    <div className="mt-space-3">
                      <ExpenseFundInterestForm
                        key={record.updated_at}
                        funds={workspace.funds}
                        deposits={fixedDeposits.deposits}
                        interestEntries={interestRecords.interest_entries}
                        record={record}
                      />
                    </div>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('No interest or TDS records yet.')}</p>
        )}
        {interestRecords.can_manage ? (
          <details className="mt-space-3 rounded-md border border-rule p-space-3">
            <summary className="min-h-12 cursor-pointer content-center">
              {t('Add Interest Record')}
            </summary>
            <div className="mt-space-3">
              <ExpenseFundInterestForm
                funds={workspace.funds}
                deposits={fixedDeposits.deposits}
                interestEntries={interestRecords.interest_entries}
              />
            </div>
          </details>
        ) : null}
      </Card>
    </>
  );
}
