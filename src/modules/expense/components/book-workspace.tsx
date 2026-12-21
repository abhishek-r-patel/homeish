// Load the P16 Accounts book data and compose module-owned sections.
import { FeatureTabs } from '@/components/home/feature-tabs';
import { Card, StatTile } from '@/components/ui/record-display';
import { getFeatureTabs } from '@/core/home/feature-tabs';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
  formatLocalizedNumber,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { ExpenseBookEntries } from '@/modules/expense/components/book-entries-section';
import {
  ExpenseDecisionForm,
  ExpenseIncomeForm,
  ExpenseRecordForm,
} from '@/modules/expense/components/book-entry-forms';
import { ExpenseNav, ExpensePager } from '@/modules/expense/components/nav';
import { ExpenseTransferForm } from '@/modules/expense/components/transfer-forms';
import { EXPENSE_STATUSES } from '@/modules/expense/schemas/account-validation';
import { expenseRangeOrDefault } from '@/modules/expense/schemas/book-read-validation';
import {
  getExpenseWorkspace,
  listExpenseEntries,
  listExpenses,
} from '@/modules/expense/server/book-read-operations';
import { EXPENSE_PAGE_SIZE } from '@/modules/expense/server/operation-context';
import Link from 'next/link';

function pageNumber(value: string | undefined) {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export async function ExpenseBookWorkspace({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    account?: string;
    page?: string;
    status?: string;
    expensesPage?: string;
    entryKind?: string;
    entryDate?: string;
    entryParty?: string;
    entryAmount?: string;
    entryReference?: string;
  }>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const search = await searchParams;
  const w = await getExpenseWorkspace();
  const range = expenseRangeOrDefault(search, w.today);
  const account = w.accounts.some((a) => a.id === search.account)
    ? (search.account ?? null)
    : null;
  const prefill = {
    accountId: account ?? undefined,
    date: search.entryDate,
    party: search.entryParty,
    amountRupees: search.entryAmount,
    reference: search.entryReference,
  };
  const status = EXPENSE_STATUSES.find((s) => s === search.status);
  const entriesPage = pageNumber(search.page);
  const expensesPage = pageNumber(search.expensesPage);
  const [entries, expenses] = await Promise.all([
    listExpenseEntries(range, account, entriesPage),
    listExpenses(status, expensesPage),
  ]);
  const query = (changes: Record<string, string | number | null>) => {
    const params = new URLSearchParams({ ...range });
    if (account) params.set('account', account);
    if (status) params.set('status', status);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) params.delete(key);
      else params.set(key, String(value));
    }
    return `/admin/expenses?${params}`;
  };

  const featureTabs = await getFeatureTabs('accounts');
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <FeatureTabs items={featureTabs} />
      <h1 className="text-title font-semibold">{t('Society Accounts')}</h1>
      <ExpenseNav current="book" canManage={w.can_manage} locale={locale} />
      <ExpenseBookOverview
        entryKind={search.entryKind}
        locale={locale}
        prefill={prefill}
        workspace={w}
      />
      <ExpenseBookEntries
        account={account}
        entries={entries}
        entriesPage={entriesPage}
        locale={locale}
        query={query}
        range={range}
        workspace={w}
      />
      <ExpenseBookExpenses
        expenses={expenses}
        expensesPage={expensesPage}
        locale={locale}
        query={query}
        status={status}
      />{' '}
    </section>
  );
}

export function ExpenseBookOverview({
  entryKind,
  locale,
  prefill,
  workspace: w,
}: {
  entryKind?: string;
  locale: Locale;
  prefill?: {
    accountId?: string;
    date?: string;
    party?: string;
    amountRupees?: string;
    reference?: string;
  };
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
  return (
    <>
      {!w.can_manage ? (
        <p>
          {t(
            'Committee access: review the books and approve large expenses recorded by others.',
          )}
        </p>
      ) : null}
      {w.accounts.length === 0 ? (
        <Card title={t('Set Up Accounts')}>
          <p>
            {t('No cash or bank accounts yet.')}{' '}
            {w.can_manage ? (
              <Link
                className="text-brand underline"
                href="/admin/expenses/setup"
              >
                {t("Add the Society's Accounts and Opening Balances")}
              </Link>
            ) : (
              t('An administrator needs to add them first.')
            )}
          </p>
        </Card>
      ) : (
        <div className="grid min-w-0 gap-space-3 medium:grid-cols-3">
          {w.accounts.map((a) => (
            <StatTile
              key={a.id}
              label={`${a.name}${a.active ? '' : ` (${t('inactive')})`}`}
              value={formatSignedCurrency(a.balance_paise)}
              context={
                a.account_type === 'cash'
                  ? t('Cash')
                  : a.account_type === 'deposit'
                    ? t('Fixed-deposit account')
                    : t('Bank account')
              }
            />
          ))}
        </div>
      )}

      <Card
        title={t('Awaiting Committee Approval')}
        description={t(
          'Expenses above {amount} post only after a committee member who did not record them approves.',
          {
            amount: formatLocalizedCurrency(
              w.settings.approval_threshold_paise,
              locale,
            ),
          },
        )}
      >
        {w.pending.length ? (
          <ul className="grid min-w-0 gap-space-3">
            {w.pending.map((e) => (
              <li
                key={e.id}
                className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-3"
              >
                <p className="text-body-strong">
                  {e.payee} · {formatLocalizedCurrency(e.amount_paise, locale)}
                </p>
                <p>
                  {formatDate(e.spent_on)} · {e.category_name} ·{' '}
                  {e.account_name} · {e.payment_mode.toUpperCase()}
                  {e.reference ? ` · ${e.reference}` : ''}
                </p>
                {e.description ? <p>{e.description}</p> : null}
                <p className="text-caption text-ink-muted">
                  {t('Recorded by')} {e.recorded_by_name}
                </p>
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
                {w.can_approve && e.recorded_by !== w.actor_id ? (
                  <div className="grid min-w-0 gap-space-3 medium:grid-cols-2">
                    <ExpenseDecisionForm expenseId={e.id} approve />
                    <ExpenseDecisionForm expenseId={e.id} approve={false} />
                  </div>
                ) : (
                  <p className="text-caption text-ink-muted">
                    {e.recorded_by === w.actor_id
                      ? t(
                          'Another committee member must approve an expense you recorded.',
                        )
                      : t('Waiting for a committee member to decide.')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('No expenses are waiting for approval.')}</p>
        )}
        {w.pendingTotal > w.pending.length ? (
          <p className="mt-space-3 text-caption text-ink-muted">
            {t('Showing the first {shown} of {total}.', {
              shown: formatLocalizedNumber(w.pending.length, locale),
              total: formatLocalizedNumber(w.pendingTotal, locale),
            })}
          </p>
        ) : null}
      </Card>

      {w.can_manage && w.accounts.some((a) => a.active) ? (
        <div className="grid min-w-0 gap-space-5 medium:grid-cols-3">
          <Card title={t('Record Expense')}>
            <ExpenseRecordForm
              accounts={w.accounts}
              categories={w.categories}
              today={w.today}
              thresholdPaise={w.settings.approval_threshold_paise}
              prefill={entryKind === 'income' ? undefined : prefill}
            />
          </Card>
          <Card title={t('Record Other Income')}>
            <ExpenseIncomeForm
              accounts={w.accounts}
              today={w.today}
              prefill={entryKind === 'income' ? prefill : undefined}
            />
          </Card>
          <Card
            title={t('Transfer Between Accounts')}
            description={t(
              'Moves money between this society’s own Accounts and is never income or expense.',
            )}
          >
            <ExpenseTransferForm accounts={w.accounts} today={w.today} />
          </Card>
        </div>
      ) : null}
    </>
  );
}

const STATUS_LABELS: Record<(typeof EXPENSE_STATUSES)[number], string> = {
  pending_approval: 'Awaiting Approval',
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
                  {t('View Private Receipt')}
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
          label={t('Expense Pages')}
        />
      </Card>
      );
    </>
  );
}
