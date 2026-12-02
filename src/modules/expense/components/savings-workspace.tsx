// Load P42 savings data and compose list, totals and selected-detail sections.
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Card, StatTile } from '@/components/ui/data-display';
import { ExpenseNav } from '@/modules/expense/components/nav';
import { SavingsDetailSection } from '@/modules/expense/components/savings-detail-section';
import { ExpenseSavingsForm } from '@/modules/expense/components/savings-plan-forms';
import {
  KIND_LABELS,
  STATUS_LABELS,
} from '@/modules/expense/components/savings-labels';
import {
  getExpenseSavings,
  getExpenseWorkspace,
  listExpenseSavings,
} from '@/modules/expense/server/book-read-operations';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';
export async function ExpenseSavingsWorkspace({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const [{ id }, workspace, list] = await Promise.all([
    searchParams,
    getExpenseWorkspace(),
    listExpenseSavings(),
  ]);
  const selected = id ? await getExpenseSavings(id) : null;
  if (id && selected?.id !== id) notFound();
  const totalExpected = list.initiatives
    .filter((initiative) => initiative.status !== 'dropped')
    .reduce((total, initiative) => total + initiative.expected_annual_paise, 0);
  const totalRealised = list.initiatives.reduce(
    (total, initiative) => total + initiative.realised_to_date_paise,
    0,
  );
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <h1 className="text-title font-semibold">{t('Savings')}</h1>
      <ExpenseNav
        current="savings"
        canManage={workspace.can_manage}
        locale={locale}
      />
      <p className="text-caption text-ink-muted">
        {t(
          'Expected savings and tracker statuses are estimates. Only evidenced realised amounts count in Realised to date. Neither changes the books, budgets or contracts.',
        )}
      </p>
      <div className="grid gap-space-3 medium:grid-cols-2">
        <StatTile
          label={t('Expected annual savings')}
          value={formatLocalizedCurrency(totalExpected, locale)}
        />
        <StatTile
          label={t('Realised to date')}
          value={formatLocalizedCurrency(totalRealised, locale)}
        />
      </div>

      <div className="grid min-w-0 gap-space-5 wide:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card title={t('Initiatives')}>
          {list.initiatives.length ? (
            <ul className="grid gap-space-2">
              {list.initiatives.map((initiative) => (
                <li
                  key={initiative.id}
                  className={`rounded-md border p-space-3 ${
                    initiative.id === selected?.id
                      ? 'border-brand bg-surface-muted'
                      : 'border-rule'
                  }`}
                >
                  <Link
                    className="grid gap-space-1 text-brand underline"
                    href={`/admin/expenses/savings?id=${initiative.id}`}
                  >
                    <span className="font-semibold">{initiative.title}</span>
                    <span className="text-caption text-ink-muted">
                      {t(STATUS_LABELS[initiative.status])} ·{' '}
                      {t(KIND_LABELS[initiative.kind])}
                    </span>
                    <span className="text-caption text-ink-muted">
                      {t('Expected')}{' '}
                      {formatLocalizedCurrency(
                        initiative.expected_annual_paise,
                        locale,
                      )}
                      {' · '}
                      {t('Realised')}{' '}
                      {formatLocalizedCurrency(
                        initiative.realised_to_date_paise,
                        locale,
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>{t('No savings initiatives have been added.')}</p>
          )}
          {list.can_manage ? (
            <details className="mt-space-4 rounded-md border border-rule p-space-3">
              <summary className="cursor-pointer">
                {t('Add initiative')}
              </summary>
              <ExpenseSavingsForm workspace={list} />
            </details>
          ) : null}
        </Card>

        <SavingsDetailSection
          list={list}
          locale={locale}
          selected={selected}
          today={workspace.today}
        />
      </div>
    </section>
  );
}
