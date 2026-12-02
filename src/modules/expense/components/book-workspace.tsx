// Load the P16 Accounts book data and compose module-owned sections.
import { FeatureTabs } from '@/components/home/feature-tabs';
import { getFeatureTabs } from '@/core/home/feature-tabs';
import { ExpenseBookEntries } from '@/modules/expense/components/book-entries-section';
import { ExpenseBookExpenses } from '@/modules/expense/components/book-expenses-section';
import { ExpenseBookOverview } from '@/modules/expense/components/book-overview-section';
import { ExpenseNav } from '@/modules/expense/components/nav';
import {
  getExpenseWorkspace,
  listExpenseEntries,
  listExpenses,
} from '@/modules/expense/server/book-read-operations';
import { EXPENSE_STATUSES } from '@/modules/expense/schemas/account-validation';
import { expenseRangeOrDefault } from '@/modules/expense/schemas/book-read-validation';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';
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
      <h1 className="text-title font-semibold">{t('Society accounts')}</h1>
      <ExpenseNav current="book" canManage={w.can_manage} locale={locale} />
      <ExpenseBookOverview locale={locale} workspace={w} />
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
