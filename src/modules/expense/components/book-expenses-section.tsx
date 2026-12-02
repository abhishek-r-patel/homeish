// Render the P16 expense register, status filter and pagination.
import Link from 'next/link';
import { Card } from '@/components/ui/data-display';
import { ExpensePager } from '@/modules/expense/components/nav';
import { listExpenses } from '@/modules/expense/server/book-read-operations';
import { EXPENSE_PAGE_SIZE } from '@/modules/expense/server/operation-context';
import { EXPENSE_STATUSES } from '@/modules/expense/schemas/account-validation';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

const STATUS_LABELS: Record<(typeof EXPENSE_STATUSES)[number], string> = {
  pending_approval: 'Awaiting approval',
  posted: 'Posted',
  rejected: 'Rejected',
};
export function ExpenseBookExpenses({
  expenses,
  expensesPage,
  locale,
  query,
  status,
}: {
  expenses: Awaited<ReturnType<typeof listExpenses>>;
  expensesPage: number;
  locale: Locale;
  query: (changes: Record<string, string | number | null>) => string;
  status: (typeof EXPENSE_STATUSES)[number] | undefined;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const formatDate = (value: string) =>
    formatLocalizedDate(
      new Date(`${value.slice(0, 10)}T00:00:00.000Z`),
      locale,
      { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' },
    );
  return (
    <>
      <Card title={t('Expenses')}>
        <nav
          aria-label={t('Expense status')}
          className="flex flex-wrap gap-space-3"
        >
          <Link
            className={status ? 'text-brand underline' : 'font-semibold'}
            href={query({ status: null, expensesPage: null })}
          >
            {t('All')}
          </Link>
          {EXPENSE_STATUSES.map((s) => (
            <Link
              key={s}
              className={
                status === s ? 'font-semibold' : 'text-brand underline'
              }
              href={query({ status: s, expensesPage: null })}
            >
              {t(STATUS_LABELS[s])}
            </Link>
          ))}
        </nav>
        <ul className="mt-space-3 grid min-w-0 gap-space-3">
          {expenses.rows.map((e) => (
            <li
              key={e.id}
              className="grid min-w-0 gap-space-1 rounded-md border border-rule p-space-3"
            >
              <p className="text-body-strong">
                {e.payee} · {formatLocalizedCurrency(e.amount_paise, locale)} ·{' '}
                {t(STATUS_LABELS[e.status])}
              </p>
              <p>
                {formatDate(e.spent_on)} · {e.category_name} · {e.account_name}
              </p>
              <p className="text-caption text-ink-muted">
                {t('Recorded by')} {e.recorded_by_name}
                {e.decided_by_name
                  ? ` · ${t(e.status === 'rejected' ? 'Rejected by {name}' : 'Approved by {name}', { name: e.decided_by_name })}`
                  : ''}
                {e.decision_note ? ` · ${e.decision_note}` : ''}
              </p>
              {e.receiptUrl ? (
                <a
                  href={e.receiptUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand underline"
                >
                  {t('View private receipt')}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
        {expenses.rows.length === 0 ? <p>{t('No expenses to show.')}</p> : null}
        <ExpensePager
          locale={locale}
          page={expensesPage}
          total={expenses.total}
          pageSize={EXPENSE_PAGE_SIZE}
          href={(page) => query({ expensesPage: page })}
          label={t('Expense pages')}
        />
      </Card>
      );
    </>
  );
}
