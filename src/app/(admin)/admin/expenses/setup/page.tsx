// Let administrators manage accounts, categories, approval settings and petty cash.
import { Card } from '@/components/ui/record-display';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
} from '@/core/i18n/format';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import {
  ExpenseAccountForm,
  ExpenseCategoryDetailsForm,
  ExpenseCategoryForm,
} from '@/modules/expense/components/account-setup-forms';
import { ExpenseAgmSettingsForm } from '@/modules/expense/components/agm';
import { ExpenseNav } from '@/modules/expense/components/nav';
import { ExpenseSettingsForm } from '@/modules/expense/components/period-forms';
import { PettyCashAssignForm } from '@/modules/expense/components/reconciliation-controls';
import { expenseFinancialYearStart } from '@/modules/expense/schemas/book-read-validation';
import {
  getExpenseAgmDraft,
  getExpenseWorkspace,
} from '@/modules/expense/server/book-read-operations';
import { getPettyCash } from '@/modules/expense/server/reconciliation-operations';
import { notFound } from 'next/navigation';

export const metadata = {
  title: 'Accounts Setup | Homeish',
  robots: { index: false, follow: false },
};

export default async function ExpenseSetupPage() {
  const locale = await getRequestLocale();
  const t = (source: string) => translateMessage(locale, source);
  const formatDate = (value: string) =>
    formatLocalizedDate(
      new Date(`${value.slice(0, 10)}T00:00:00.000Z`),
      locale,
      { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' },
    );
  const w = await getExpenseWorkspace();
  if (!w.can_manage) notFound();
  const [petty, agm] = await Promise.all([
    getPettyCash(),
    getExpenseAgmDraft(expenseFinancialYearStart(w.today)),
  ]);
  const pettyAccount = petty.account ?? petty.cash_account;
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <h1 className="text-title font-semibold">{t('Accounts Setup')}</h1>
      <ExpenseNav current="setup" canManage locale={locale} />
      {Object.values(w.settingsAccess).some(Boolean) ? (
        <Card title={t('Approval and Collections')}>
          <ExpenseSettingsForm
            key={w.settings.updated_at ?? 'new'}
            workspace={w}
          />
        </Card>
      ) : null}
      <Card
        title={t('AGM Report Sections')}
        description={t(
          'All sections are on by default. Disabled sections stay out of the draft and PDF.',
        )}
      >
        <ExpenseAgmSettingsForm
          key={agm.settings_updated_at}
          sections={agm.sections}
          updatedAt={agm.settings_updated_at}
        />
      </Card>
      <Card
        title={t('Cash, Bank and Deposit Accounts')}
        description={t(
          'Opening balances are fixed once an account has entries.',
        )}
      >
        <div className="grid min-w-0 gap-space-3">
          {w.accounts.map((a) => (
            <details
              key={a.id}
              className="rounded-md border border-rule p-space-3"
            >
              <summary className="min-h-12 cursor-pointer content-center">
                {a.name}
                {a.active ? '' : ` ${t('(inactive)')}`} ·{' '}
                {`${a.balance_paise < 0 ? '-' : ''}${formatLocalizedCurrency(Math.abs(a.balance_paise), locale)}`}{' '}
                · {t('opened')} {formatDate(a.opening_on)}
              </summary>
              <ExpenseAccountForm
                key={a.updated_at}
                account={a}
                today={w.today}
              />
            </details>
          ))}
          <details className="rounded-md border border-rule p-space-3">
            <summary className="min-h-12 cursor-pointer content-center">
              {t('Add Account')}
            </summary>
            <ExpenseAccountForm today={w.today} />
          </details>
        </div>
      </Card>
      <Card
        title={t('Petty Cash')}
        description={t(
          'The custodian can open the petty cash page and record counts. Changing the custodian needs a handover count.',
        )}
      >
        {pettyAccount ? (
          <>
            <p>
              {pettyAccount.name} · {t('Custodian')}:{' '}
              {petty.custodian?.full_name ?? t('Not named')}
            </p>
            <PettyCashAssignForm
              key={petty.custodian?.user_id ?? 'none'}
              accountId={pettyAccount.id}
              members={petty.members}
              currentCustodianId={petty.custodian?.user_id ?? null}
            />
          </>
        ) : (
          <p>{t('Add an active cash account first.')}</p>
        )}
      </Card>
      <Card title={t('Expense Categories')}>
        <div className="grid min-w-0 gap-space-3">
          {w.categories.map((c) => (
            <details
              key={c.id}
              className="rounded-md border border-rule p-space-3"
            >
              <summary className="min-h-12 cursor-pointer content-center">
                {c.name}
                {c.active ? '' : ` ${t('(inactive)')}`}
              </summary>
              <ExpenseCategoryForm key={c.updated_at} category={c} />
              <ExpenseCategoryDetailsForm
                key={`${c.id}-${c.detail_version}`}
                category={c}
                groupSuggestions={w.group_suggestions}
                staff={w.staff}
              />
            </details>
          ))}
          <details className="rounded-md border border-rule p-space-3">
            <summary className="min-h-12 cursor-pointer content-center">
              {t('Add Category')}
            </summary>
            <ExpenseCategoryForm />
          </details>
        </div>
      </Card>
    </section>
  );
}
