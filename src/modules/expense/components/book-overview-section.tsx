// Render P16 Accounts balances, approvals and new-entry controls.
import Link from 'next/link';
import { Card, StatTile } from '@/components/ui/data-display';
import {
  ExpenseDecisionForm,
  ExpenseIncomeForm,
  ExpenseRecordForm,
} from '@/modules/expense/components/book-entry-forms';
import { ExpenseTransferForm } from '@/modules/expense/components/transfer-forms';
import { getExpenseWorkspace } from '@/modules/expense/server/book-read-operations';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
  formatLocalizedNumber,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

export function ExpenseBookOverview({
  locale,
  workspace: w,
}: {
  locale: Locale;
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
        <Card title={t('Set up accounts')}>
          <p>
            {t('No cash or bank accounts yet.')}{' '}
            {w.can_manage ? (
              <Link
                className="text-brand underline"
                href="/admin/expenses/setup"
              >
                {t("Add the society's accounts and opening balances")}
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
        title={t('Awaiting committee approval')}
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
                    {t('View private receipt')}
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
          <Card title={t('Record expense')}>
            <ExpenseRecordForm
              accounts={w.accounts}
              categories={w.categories}
              today={w.today}
              thresholdPaise={w.settings.approval_threshold_paise}
            />
          </Card>
          <Card title={t('Record other income')}>
            <ExpenseIncomeForm accounts={w.accounts} today={w.today} />
          </Card>
          <Card
            title={t('Transfer between accounts')}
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
