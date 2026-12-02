// Render P40 balances, suggested mappings and entry allocations.
import { Card } from '@/components/ui/data-display';
import { FundAllocationListSection } from '@/modules/expense/components/fund-allocation-list-section';
import { ExpenseFundBulkSuggestionsForm } from '@/modules/expense/components/fund-allocation-forms';
import { ExpenseFundMappingForm } from '@/modules/expense/components/fund-setup-forms';
import type {
  ExpenseFundActivity,
  ExpenseFundBillingMappings,
  ExpenseFundBillingSuggestions,
  ExpenseFunds,
} from '@/modules/expense/components/fund-section-types';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

export function FundActivitySection({
  activity,
  allocationPage,
  billingMappings,
  billingSuggestions,
  cutover,
  locale,
  workspace,
}: {
  activity: ExpenseFundActivity;
  allocationPage: number;
  billingMappings: ExpenseFundBillingMappings;
  billingSuggestions: ExpenseFundBillingSuggestions;
  cutover?: string;
  locale: Locale;
  workspace: ExpenseFunds;
}) {
  const opening = workspace.opening;
  const billingSuggestionByEntry = new Map(
    billingSuggestions.map((suggestion) => [
      suggestion.entry_id,
      suggestion.allocations,
    ]),
  );
  const suggestableEntries = activity.entries.filter(
    (entry) =>
      entry.suggested_fund_id !== null &&
      entry.allocations.length === 0 &&
      !entry.month_closed,
  );
  const billingSuggestableEntries = activity.entries.filter((entry) =>
    billingSuggestionByEntry.has(entry.entry_id),
  );
  const bulkSuggestableEntries = [
    ...suggestableEntries,
    ...billingSuggestableEntries.filter(
      (entry) =>
        !suggestableEntries.some((item) => item.entry_id === entry.entry_id),
    ),
  ];
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      {opening ? (
        <>
          <Card
            title={t('Fund balances')}
            description={t(
              'Balances are derived from the opening and confirmed Accounts entries.',
            )}
          >
            <div className="grid gap-space-3 medium:grid-cols-2">
              {activity.balances.map((balance) => (
                <div
                  key={balance.fund_id}
                  className="grid gap-space-1 rounded-md border border-rule p-space-3"
                >
                  <p className="text-body-strong">{balance.fund_name}</p>
                  <p>
                    {formatLocalizedCurrency(balance.balance_paise, locale)}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {t('Opening {amount}', {
                      amount: formatLocalizedCurrency(
                        balance.opening_paise,
                        locale,
                      ),
                    })}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-space-3 rounded-md border border-rule-strong p-space-3">
              <p className="text-body-strong">{t('Unallocated')}</p>
              <p>
                {activity.unallocated_paise === null
                  ? t('Not available')
                  : formatLocalizedCurrency(activity.unallocated_paise, locale)}
              </p>
              <p className="text-caption text-ink-muted">
                {t(
                  'Unconfirmed entries and new account openings stay here until an admin confirms their fund.',
                )}
              </p>
            </div>
          </Card>

          <Card
            title={t('Suggested fund mappings')}
            description={t(
              'A mapping suggests a full entry split. It is not applied until an admin confirms the entry.',
            )}
          >
            <div className="grid gap-space-4 medium:grid-cols-3">
              <div className="grid gap-space-3">
                <h3 className="font-semibold">{t('Expense categories')}</h3>
                {activity.mappings.expense_categories.length ? (
                  activity.mappings.expense_categories.map((mapping) =>
                    workspace.can_manage ? (
                      <ExpenseFundMappingForm
                        key={`${mapping.category_id}:${mapping.updated_at ?? 'new'}`}
                        label={mapping.category_name}
                        sourceKind="expense_category"
                        sourceId={mapping.category_id}
                        incomeKind={null}
                        fundId={mapping.fund_id}
                        updatedAt={mapping.updated_at}
                        funds={workspace.funds}
                      />
                    ) : (
                      <p
                        key={mapping.category_id}
                        className="rounded-md border border-rule p-space-3"
                      >
                        {mapping.category_name}:{' '}
                        {workspace.funds.find(
                          (fund) => fund.id === mapping.fund_id,
                        )?.name ?? t('No suggested fund')}
                      </p>
                    ),
                  )
                ) : (
                  <p>{t('No active expense categories.')}</p>
                )}
              </div>
              <div className="grid gap-space-3">
                <h3 className="font-semibold">{t('Income types')}</h3>
                {activity.mappings.income_kinds.map((mapping) => {
                  const label = t(
                    mapping.income_kind === 'donation'
                      ? 'Donation'
                      : mapping.income_kind === 'interest'
                        ? 'Interest'
                        : 'Other income',
                  );
                  return workspace.can_manage ? (
                    <ExpenseFundMappingForm
                      key={`${mapping.income_kind}:${mapping.updated_at ?? 'new'}`}
                      label={label}
                      sourceKind="income_kind"
                      sourceId={null}
                      incomeKind={mapping.income_kind}
                      fundId={mapping.fund_id}
                      updatedAt={mapping.updated_at}
                      funds={workspace.funds}
                    />
                  ) : (
                    <p
                      key={mapping.income_kind}
                      className="rounded-md border border-rule p-space-3"
                    >
                      {label}:{' '}
                      {workspace.funds.find(
                        (fund) => fund.id === mapping.fund_id,
                      )?.name ?? t('No suggested fund')}
                    </p>
                  );
                })}
              </div>
              <div className="grid gap-space-3">
                <h3 className="font-semibold">{t('Billing charges')}</h3>
                {billingMappings.length ? (
                  billingMappings.map((mapping) =>
                    workspace.can_manage ? (
                      <ExpenseFundMappingForm
                        key={`${mapping.charge_type_id}:${mapping.updated_at ?? 'new'}`}
                        label={mapping.charge_name}
                        sourceKind="billing_charge"
                        sourceId={mapping.charge_type_id}
                        incomeKind={null}
                        fundId={mapping.fund_id}
                        updatedAt={mapping.updated_at}
                        funds={workspace.funds}
                      />
                    ) : (
                      <p
                        key={mapping.charge_type_id}
                        className="rounded-md border border-rule p-space-3"
                      >
                        {mapping.charge_name}:{' '}
                        {workspace.funds.find(
                          (fund) => fund.id === mapping.fund_id,
                        )?.name ?? t('No suggested fund')}
                      </p>
                    ),
                  )
                ) : (
                  <p>{t('No active Billing charges.')}</p>
                )}
              </div>
            </div>
          </Card>

          {workspace.can_manage && bulkSuggestableEntries.length ? (
            <Card
              title={t('Confirm suggested splits')}
              description={t(
                'Selected entries are confirmed together. Closed-month entries are never confirmed.',
              )}
            >
              <ExpenseFundBulkSuggestionsForm
                entries={bulkSuggestableEntries}
                suggestions={billingSuggestions}
              />
            </Card>
          ) : null}

          <FundAllocationListSection
            activity={activity}
            allocationPage={allocationPage}
            billingSuggestions={billingSuggestions}
            cutover={cutover}
            locale={locale}
            workspace={workspace}
          />
        </>
      ) : null}
    </>
  );
}
