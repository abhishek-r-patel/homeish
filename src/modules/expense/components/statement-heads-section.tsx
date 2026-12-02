// Render P41 receipts, payments, monthly heads and category shares.
import { Card } from '@/components/ui/record-display';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import { getExpenseStatements } from '@/modules/expense/server/book-read-operations';
import { incomeSourceLabel } from '@/modules/expense/server/export-format';

export function StatementHeadsSection({
  locale,
  statements,
}: {
  locale: Locale;
  statements: Awaited<ReturnType<typeof getExpenseStatements>>;
}) {
  const t = (source: string) => translateMessage(locale, source);
  const money = (value: number) => formatLocalizedCurrency(value, locale);
  const percent = (value: number | null) =>
    value === null ? '—' : `${value.toFixed(2)}%`;
  const formatMonth = (value: string) =>
    formatLocalizedDate(new Date(`${value}T00:00:00.000Z`), locale, {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const displayHead = (
    kind: 'receipt' | 'payment',
    label: string,
    translate: (source: string) => string,
  ) =>
    kind === 'receipt' ? translate(incomeSourceLabel(label)) : translate(label);
  const allHeads = [
    ...statements.receipt_heads.map((head) => ({
      kind: 'receipt' as const,
      key: head.key,
      label: head.label,
    })),
    ...statements.payment_heads.map((head) => ({
      kind: 'payment' as const,
      key: head.key,
      label: head.label,
    })),
  ];
  return (
    <>
      <Card title={t('Receipts and payments')}>
        <dl className="grid min-w-0 gap-space-2">
          {[
            [t('Opening money held'), statements.opening_money_paise],
            [
              t('Opening balances of accounts added'),
              statements.accounts_added_opening_paise,
            ],
            [t('Receipts'), statements.receipts_paise],
            [t('Payments'), -statements.payments_paise],
            [
              t('Held amenity deposit receipts'),
              statements.held_deposit_receipts_paise,
            ],
            [
              t('Held amenity deposit refunds'),
              -statements.held_deposit_refunds_paise,
            ],
            [
              t('Retained deposit income (non-cash reclassification)'),
              statements.retained_deposit_income_paise,
            ],
            [t('Closing money held'), statements.closing_money_paise],
          ].map(([label, value]) => (
            <div
              className="flex min-w-0 items-baseline justify-between gap-space-3 border-b border-rule pb-space-2 last:border-0"
              key={String(label)}
            >
              <dt>{label}</dt>
              <dd className="text-body-strong">{money(Number(value))}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-space-4 grid min-w-0 gap-space-4 medium:grid-cols-2">
          <div>
            <h3 className="font-semibold">{t('Receipts by head')}</h3>
            {statements.receipt_heads.length === 0 ? (
              <p className="mt-space-2 text-ink-muted">
                {t('No receipts in this period.')}
              </p>
            ) : (
              <ul className="mt-space-2 grid gap-space-2">
                {statements.receipt_heads.map((head) => (
                  <li
                    className="flex justify-between gap-space-3"
                    key={head.key}
                  >
                    <span>{t(incomeSourceLabel(head.label))}</span>
                    <span>{money(head.amount_paise)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="font-semibold">{t('Payments by head')}</h3>
            {statements.payment_heads.length === 0 ? (
              <p className="mt-space-2 text-ink-muted">
                {t('No payments in this period.')}
              </p>
            ) : (
              <ul className="mt-space-2 grid gap-space-2">
                {statements.payment_heads.map((head) => (
                  <li
                    className="flex justify-between gap-space-3"
                    key={head.key}
                  >
                    <span>{t(head.label)}</span>
                    <span>{money(head.amount_paise)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Card>

      <Card title={t('Month by head')}>
        {allHeads.length === 0 ? (
          <p>{t('No income or expenditure in this period.')}</p>
        ) : (
          <div className="max-w-full overflow-x-auto">
            <table className="w-full min-w-max border-collapse text-caption">
              <thead>
                <tr>
                  <th className="sticky left-0 border border-rule bg-surface p-space-2 text-left">
                    {t('Month')}
                  </th>
                  {allHeads.map((head) => (
                    <th
                      className="border border-rule p-space-2 text-left"
                      key={`${head.kind}-${head.key}`}
                    >
                      {displayHead(head.kind, head.label, t)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {statements.months.map((month) => (
                  <tr key={month.month}>
                    <th className="sticky left-0 border border-rule bg-surface p-space-2 text-left">
                      {formatMonth(month.month)}
                    </th>
                    {allHeads.map((head) => {
                      const value = month.heads.find(
                        (row) => row.kind === head.kind && row.key === head.key,
                      );
                      return (
                        <td
                          className="border border-rule p-space-2 text-right tabular-nums"
                          key={`${month.month}-${head.kind}-${head.key}`}
                        >
                          {money(value?.amount_paise ?? 0)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={t('Expenditure share by category')}>
        {statements.figures.category_shares.length === 0 ? (
          <p>{t('No expenditure in this period.')}</p>
        ) : (
          <ul className="grid gap-space-2">
            {statements.figures.category_shares.map((row) => (
              <li
                className="flex flex-wrap items-baseline justify-between gap-space-3"
                key={row.category}
              >
                <span>{row.category}</span>
                <span>
                  {money(row.expense_paise)} · {percent(row.share_percent)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
