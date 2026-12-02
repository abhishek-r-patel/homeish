// Render the P41 read-only financial position summary.
import { Card } from '@/components/ui/data-display';
import { getExpenseFinancialPosition } from '@/modules/expense/server/book-read-operations';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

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
        title={t('Financial position summary — not a balance sheet')}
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
            {t('As at')}
            <input
              type="date"
              name="asOf"
              max={today}
              defaultValue={positionDate}
              className={fieldClass}
            />
          </label>
          <button className="min-h-12 rounded-md border border-rule px-space-4">
            {t('Show position')}
          </button>
          <a
            className="min-h-12 content-center text-brand underline"
            href={`/api/expense/export?${positionPdf}`}
          >
            {t('Download position PDF')}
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
            <dt>{t('Cash and bank accounts')}</dt>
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
            <dt>{t('Member dues still owed (Billing)')}</dt>
            <dd>{optionalMoney(position.member_dues_paise)}</dd>
          </div>
          <div className="flex justify-between gap-space-3">
            <dt>{t('Unpaid vendor bills (Vendors)')}</dt>
            <dd>{optionalMoney(position.vendor_bills_paise)}</dd>
          </div>
        </dl>
        <div className="mt-space-4">
          <h3 className="font-semibold">
            {t('Fixed deposits — not added to totals')}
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
