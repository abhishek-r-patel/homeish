// Load the P41 statement data and compose module-owned report sections.
import { Banner } from '@/components/ui/feedback';
import { Card, StatTile } from '@/components/ui/record-display';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { ExpenseNav } from '@/modules/expense/components/nav';
import { StatementHeadsSection } from '@/modules/expense/components/statement-heads-section';
import { expenseRangeOrDefault } from '@/modules/expense/schemas/book-read-validation';
import {
  getExpenseFinancialPosition,
  getExpenseMultiYear,
  getExpenseStatements,
  getExpenseWorkspace,
} from '@/modules/expense/server/book-read-operations';
import { incomeSourceLabel } from '@/modules/expense/server/export-format';
import { z } from 'zod';

export async function ExpenseStatementsWorkspace({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; asOf?: string }>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const search = await searchParams;
  const workspace = await getExpenseWorkspace();
  const range = expenseRangeOrDefault(search, workspace.today);
  const asOf = z.iso.date().safeParse(search.asOf);
  const positionDate = asOf.success
    ? asOf.data > workspace.today
      ? workspace.today
      : asOf.data
    : workspace.today;
  const [statements, position, comparison] = await Promise.all([
    getExpenseStatements(range),
    getExpenseFinancialPosition(positionDate),
    getExpenseMultiYear(),
  ]);
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <h1 className="text-title font-semibold">{t('Accounts Statements')}</h1>
      <ExpenseNav
        current="statements"
        canManage={workspace.can_manage}
        locale={locale}
      />
      <StatementPeriodSection
        locale={locale}
        range={range}
        statements={statements}
      />
      <StatementHeadsSection locale={locale} statements={statements} />
      <StatementPositionSection
        locale={locale}
        position={position}
        positionDate={positionDate}
        range={range}
        today={workspace.today}
      />
      <StatementComparisonSection
        comparison={comparison}
        locale={locale}
      />{' '}
    </section>
  );
}

export function StatementPeriodSection({
  locale,
  range,
  statements,
}: {
  locale: Locale;
  range: { from: string; to: string };
  statements: Awaited<ReturnType<typeof getExpenseStatements>>;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const formatDate = (value: string) =>
    formatLocalizedDate(new Date(`${value}T00:00:00.000Z`), locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const money = (value: number) => formatLocalizedCurrency(value, locale);
  const percent = (value: number | null) =>
    value === null ? '—' : `${value.toFixed(2)}%`;
  const rangeQuery = new URLSearchParams(range);
  const statementPdf = new URLSearchParams({
    ...range,
    report: 'statements',
    format: 'pdf',
  });
  const fieldClass =
    'min-h-12 min-w-0 rounded-md border border-rule-strong bg-surface px-space-3';
  return (
    <>
      <Card title={t('Statement Period')}>
        <form
          method="get"
          className="grid min-w-0 gap-space-3 medium:grid-cols-3"
        >
          <label className="grid min-w-0 gap-space-1">
            {t('From')}
            <input
              type="date"
              name="from"
              defaultValue={range.from}
              className={fieldClass}
            />
          </label>
          <label className="grid min-w-0 gap-space-1">
            {t('To')}
            <input
              type="date"
              name="to"
              defaultValue={range.to}
              className={fieldClass}
            />
          </label>
          <button
            type="submit"
            className="min-h-12 self-end rounded-md border border-rule"
          >
            {t('Show Statements')}
          </button>
        </form>
        <p className="mt-space-3 text-caption text-ink-muted">
          {t('{from} to {to}. Read-only; periods up to two years.', {
            from: formatDate(statements.from),
            to: formatDate(statements.to),
          })}
        </p>
        <div className="mt-space-3 flex flex-wrap gap-space-4">
          <a
            className="text-brand underline"
            href={`/api/expense/export?${rangeQuery}&report=statements&format=csv`}
          >
            {t('Download Statements CSV')}
          </a>
          <a
            className="text-brand underline"
            href={`/api/expense/export?${statementPdf}`}
          >
            {t('Download Statements PDF')}
          </a>
        </div>
      </Card>

      {!statements.identity_matches ? (
        <Banner tone="danger" title={t('The Statement Does Not Reconcile')}>
          {t(
            'Refresh the report and contact an administrator before using it.',
          )}
        </Banner>
      ) : null}

      <div className="grid min-w-0 gap-space-3 medium:grid-cols-2 wide:grid-cols-4">
        <StatTile
          label={t('Average Monthly Expenditure')}
          value={`${money(statements.figures.average_monthly_expense_paise)} · ${statements.figures.average_months} ${t('months')}`}
        />
        <StatTile
          label={t('Months of Cash Cover')}
          value={
            statements.figures.cash_cover_months === null
              ? t('Not available')
              : statements.figures.cash_cover_months.toFixed(2)
          }
        />
        <StatTile
          label={t('Income Change from Last Year')}
          value={percent(statements.figures.income_change_percent)}
        />
        <StatTile
          label={t('Expenditure Change from Last Year')}
          value={percent(statements.figures.expenditure_change_percent)}
        />
      </div>
    </>
  );
}

export function StatementPositionSection({
  locale,
  position,
  positionDate,
  range,
  today,
}: {
  locale: Locale;
  position: Awaited<ReturnType<typeof getExpenseFinancialPosition>>;
  positionDate: string;
  range: { from: string; to: string };
  today: string;
}) {
  const t = (source: string) => translateMessage(locale, source);
  const money = (value: number) => formatLocalizedCurrency(value, locale);
  const optionalMoney = (value: number | null) =>
    value === null ? t('Not available') : money(value);
  const positionPdf = new URLSearchParams({
    report: 'position',
    asOf: positionDate,
    format: 'pdf',
  });
  const fieldClass =
    'min-h-12 min-w-0 rounded-md border border-rule-strong bg-surface px-space-3';
  return (
    <>
      <Card
        title={t('Financial Position Summary — Not a Balance Sheet')}
        description={t(
          'Every line names its Accounts, Billing, Vendors or fund source.',
        )}
      >
        <form
          method="get"
          className="mb-space-4 flex min-w-0 flex-wrap items-end gap-space-3"
        >
          <input type="hidden" name="from" value={range.from} />
          <input type="hidden" name="to" value={range.to} />
          <label className="grid min-w-0 gap-space-1">
            {t('As At')}
            <input
              type="date"
              name="asOf"
              max={today}
              defaultValue={positionDate}
              className={fieldClass}
            />
          </label>
          <button className="min-h-12 rounded-md border border-rule px-space-4">
            {t('Show Position')}
          </button>
          <a
            className="min-h-12 content-center text-brand underline"
            href={`/api/expense/export?${positionPdf}`}
          >
            {t('Download Position PDF')}
          </a>
        </form>
        <dl className="grid gap-space-2">
          {position.accounts.map((account) => (
            <div className="flex justify-between gap-space-3" key={account.id}>
              <dt>
                {account.account} · {t(account.account_type)}
              </dt>
              <dd>{optionalMoney(account.balance_paise)}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-space-3 border-b border-rule pb-space-2">
            <dt>{t('Cash and Bank Accounts')}</dt>
            <dd>{money(position.accounts_total_paise)}</dd>
          </div>
          {position.funds_enabled ? (
            <>
              {position.funds.map((fund) => (
                <div
                  className="flex justify-between gap-space-3"
                  key={fund.fund}
                >
                  <dt>
                    {t('Fund')} · {fund.fund}
                  </dt>
                  <dd>{money(fund.balance_paise)}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-space-3 border-b border-rule pb-space-2">
                <dt>{t('Unallocated')}</dt>
                <dd>{optionalMoney(position.unallocated_paise)}</dd>
              </div>
            </>
          ) : null}
          <div className="flex justify-between gap-space-3">
            <dt>{t('Member Dues Still Owed (Billing)')}</dt>
            <dd>{optionalMoney(position.member_dues_paise)}</dd>
          </div>
          <div className="flex justify-between gap-space-3">
            <dt>{t('Unpaid Vendor Bills (Vendors)')}</dt>
            <dd>{optionalMoney(position.vendor_bills_paise)}</dd>
          </div>
        </dl>
        <div className="mt-space-4">
          <h3 className="font-semibold">
            {t('Fixed Deposits — Not Added to Totals')}
          </h3>
          {position.fixed_deposits.length === 0 ? (
            <p className="mt-space-2 text-ink-muted">
              {t('No fixed deposits recorded.')}
            </p>
          ) : (
            <ul className="mt-space-2 grid gap-space-2">
              {position.fixed_deposits.map((deposit, index) => (
                <li
                  className="flex flex-wrap justify-between gap-space-3"
                  key={`${deposit.bank_name}-${index}`}
                >
                  <span>
                    {deposit.bank_name}
                    {deposit.reference ? ` · ${deposit.reference}` : ''}
                  </span>
                  <span>{optionalMoney(deposit.principal_paise)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}

export function StatementComparisonSection({
  comparison,
  locale,
}: {
  comparison: Awaited<ReturnType<typeof getExpenseMultiYear>>;
  locale: Locale;
}) {
  const t = (source: string) => translateMessage(locale, source);
  const money = (value: number) => formatLocalizedCurrency(value, locale);
  const percent = (value: number | null) =>
    value === null ? '—' : `${value.toFixed(2)}%`;
  const displayHead = (
    kind: 'receipt' | 'payment',
    label: string,
    translate: (source: string) => string,
  ) =>
    kind === 'receipt' ? translate(incomeSourceLabel(label)) : translate(label);
  const yearLabel = (value: string) => {
    const year = Number(value.slice(0, 4));
    return `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
  };
  return (
    <>
      <Card title={t('Five Financial Years')}>
        <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-max border-collapse">
            <thead>
              <tr>
                <th className="sticky left-0 border border-rule bg-surface p-space-3 text-left">
                  {t('Financial Year')}
                </th>
                <th className="border border-rule p-space-3 text-left">
                  {t('Income')}
                </th>
                <th className="border border-rule p-space-3 text-left">
                  {t('Expenditure')}
                </th>
              </tr>
            </thead>
            <tbody>
              {comparison.years.map((year) => (
                <tr key={year.financial_year_start}>
                  <th className="sticky left-0 border border-rule bg-surface p-space-3 text-left">
                    {yearLabel(year.financial_year_start)}
                    {year.is_current ? ` · ${t('Year to date')}` : ''}
                    {!year.is_current && year.part_year
                      ? ` · ${t('Part year')}`
                      : ''}
                  </th>
                  <td className="border border-rule p-space-3 tabular-nums">
                    {year.not_available
                      ? t('Not available')
                      : money(year.income_paise)}
                  </td>
                  <td className="border border-rule p-space-3 tabular-nums">
                    {year.not_available
                      ? t('Not available')
                      : money(year.expense_paise)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-space-4 grid gap-space-3">
          {comparison.years.map((year) => (
            <details
              className="rounded-md border border-rule p-space-3"
              key={`heads-${year.financial_year_start}`}
            >
              <summary className="min-h-12 cursor-pointer content-center font-semibold">
                {yearLabel(year.financial_year_start)} · {t('Heads')}
              </summary>
              {year.not_available ? (
                <p className="mt-space-2">{t('Not available')}</p>
              ) : (
                <ul className="mt-space-3 grid gap-space-2">
                  {year.heads.map((head) => (
                    <li
                      className="flex flex-wrap justify-between gap-space-3"
                      key={`${year.financial_year_start}-${head.kind}-${head.key}`}
                    >
                      <span>{displayHead(head.kind, head.label, t)}</span>
                      <span>
                        {money(head.amount_paise)} ·{' '}
                        {percent(head.change_percent)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </details>
          ))}
        </div>
      </Card>
    </>
  );
}
