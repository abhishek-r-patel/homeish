// Render the P16 cash-and-bank book filters, entries and reversal forms.
import { Card } from '@/components/ui/record-display';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
  formatLocalizedNumber,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import { ExpenseReverseForm } from '@/modules/expense/components/book-entry-forms';
import { ExpensePager } from '@/modules/expense/components/nav';
import { ExpenseTransferReverseForm } from '@/modules/expense/components/transfer-forms';
import {
  getExpenseWorkspace,
  listExpenseEntries,
} from '@/modules/expense/server/book-read-operations';
import {
  entrySourceLabel,
  incomeSourceLabel,
} from '@/modules/expense/server/export-format';
import { EXPENSE_PAGE_SIZE } from '@/modules/expense/server/operation-context';

export function ExpenseBookEntries({
  account,
  entries,
  entriesPage,
  locale,
  query,
  range,
  workspace: w,
}: {
  account: string | null;
  entries: Awaited<ReturnType<typeof listExpenseEntries>>;
  entriesPage: number;
  locale: Locale;
  query: (changes: Record<string, string | number | null>) => string;
  range: { from: string; to: string };
  workspace: Awaited<ReturnType<typeof getExpenseWorkspace>>;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const formatDate = (value: string) =>
    formatLocalizedDate(
      new Date(`${value.slice(0, 10)}T00:00:00.000Z`),
      locale,
      { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' },
    );
  const formatSignedCurrency = (paise: number) =>
    `${paise < 0 ? '-' : ''}${formatLocalizedCurrency(Math.abs(paise), locale)}`;
  const fieldClass =
    'min-h-12 min-w-0 rounded-md border border-rule-strong bg-surface px-space-3';
  return (
    <>
      <Card
        title={t('Cash and Bank Book')}
        description={t(
          'Entries are permanent. Correct mistakes by recording a reversal.',
        )}
      >
        <form
          method="get"
          className="grid min-w-0 gap-space-3 medium:grid-cols-4"
        >
          <label className="grid min-w-0 gap-space-1">
            {t('From')}
            <input
              type="date"
              name="from"
              defaultValue={range.from}
              max={w.today}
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
          <label className="grid min-w-0 gap-space-1">
            {t('Account')}
            <select
              name="account"
              defaultValue={account ?? ''}
              className={fieldClass}
            >
              <option value="">{t('All Accounts')}</option>
              {w.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="min-h-12 self-end rounded-md border border-rule"
          >
            {t('Show Entries')}
          </button>
        </form>
        <p className="mt-space-3 text-caption text-ink-muted">
          {t('{count} entries from {from} to {to}.', {
            count: formatLocalizedNumber(entries.total, locale),
            from: formatDate(range.from),
            to: formatDate(range.to),
          })}
        </p>
        <ul className="mt-space-3 grid min-w-0 gap-space-3">
          {entries.rows.map((e) => (
            <li
              key={e.id}
              className="grid min-w-0 gap-space-1 rounded-md border border-rule p-space-3"
            >
              <p className="flex flex-wrap justify-between gap-space-2 text-body-strong">
                <span>
                  {formatDate(e.entry_date)} · {e.counterparty}
                </span>
                <span className={e.direction === 'in' ? 'text-success' : ''}>
                  {e.direction === 'in' ? '+' : '−'}
                  {formatLocalizedCurrency(e.amount_paise, locale)}
                </span>
              </p>
              <p>
                {t('Voucher')} {e.voucher_no} · {entrySourceLabel(e.source)} ·{' '}
                {e.category_name ??
                  (e.income_kind ? incomeSourceLabel(e.income_kind) : '')}{' '}
                · {e.account_name}
                {e.reference ? ` · ${e.reference}` : ''}
              </p>
              {e.running_balance_paise !== null ? (
                <p className="text-caption text-ink-muted">
                  {t('Balance')} {formatSignedCurrency(e.running_balance_paise)}
                </p>
              ) : null}
              {e.description ? (
                <p className="text-caption text-ink-muted">{e.description}</p>
              ) : null}
              {e.source === 'transfer' && e.transfer_account_name ? (
                <p className="text-caption text-ink-muted">
                  {t(
                    e.direction === 'out'
                      ? 'Transferred to {account}'
                      : 'Transferred from {account}',
                    { account: e.transfer_account_name },
                  )}
                </p>
              ) : null}
              {e.reversed_by_entry_id ? (
                <p className="text-caption text-ink-muted">{t('Reversed.')}</p>
              ) : null}
              {e.receiptUrl ? (
                <a
                  href={e.receiptUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand underline"
                >
                  {t('View Private Receipt')}
                </a>
              ) : null}
              {w.can_manage &&
              (e.source === 'expense' || e.source === 'income') &&
              !e.reversed_by_entry_id ? (
                <details>
                  <summary className="min-h-12 cursor-pointer content-center">
                    {t('Reverse Entry')}
                  </summary>
                  <ExpenseReverseForm entryId={e.id} today={w.today} />
                </details>
              ) : null}
              {w.can_manage &&
              e.source === 'transfer' &&
              e.direction === 'out' &&
              e.transfer_pair_id &&
              !e.reversed_by_entry_id ? (
                <details>
                  <summary className="min-h-12 cursor-pointer content-center">
                    {t('Reverse Both Transfer Entries')}
                  </summary>
                  <ExpenseTransferReverseForm
                    transferPairId={e.transfer_pair_id}
                    today={w.today}
                  />
                </details>
              ) : null}
            </li>
          ))}
        </ul>
        <ExpensePager
          locale={locale}
          page={entriesPage}
          total={entries.total}
          pageSize={EXPENSE_PAGE_SIZE}
          href={(page) => query({ page })}
          label={t('Cash and Bank Book Pages')}
        />
      </Card>
    </>
  );
}
