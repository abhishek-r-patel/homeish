// Render P40 balances, suggested mappings and entry allocations.
import { Card } from '@/components/ui/record-display';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import {
  ExpenseFundAllocationForm,
  ExpenseFundBulkSuggestionsForm,
} from '@/modules/expense/components/fund-allocation-forms';
import { ExpenseFundAllocationCorrectionForm } from '@/modules/expense/components/fund-correction-forms';
import { localizedFundDate } from '@/modules/expense/components/fund-display';
import type {
  ExpenseFundActivity,
  ExpenseFundBillingMappings,
  ExpenseFundBillingSuggestions,
  ExpenseFunds,
} from '@/modules/expense/components/fund-section-types';
import { ExpenseFundMappingForm } from '@/modules/expense/components/fund-setup-forms';
import { ExpensePager } from '@/modules/expense/components/nav';
import { EXPENSE_PAGE_SIZE } from '@/modules/expense/server/operation-context';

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
            title={t('Fund Balances')}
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
            title={t('Suggested Fund Mappings')}
            description={t(
              'A mapping suggests a full entry split. It is not applied until an admin confirms the entry.',
            )}
          >
            <div className="grid gap-space-4 medium:grid-cols-3">
              <div className="grid gap-space-3">
                <h3 className="font-semibold">{t('Expense Categories')}</h3>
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
                <h3 className="font-semibold">{t('Income Types')}</h3>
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
                <h3 className="font-semibold">{t('Billing Charges')}</h3>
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
              title={t('Confirm Suggested Splits')}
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

export function FundAllocationListSection({
  activity,
  allocationPage,
  billingSuggestions,
  cutover,
  locale,
  workspace,
}: {
  activity: ExpenseFundActivity;
  allocationPage: number;
  billingSuggestions: ExpenseFundBillingSuggestions;
  cutover?: string;
  locale: Locale;
  workspace: ExpenseFunds;
}) {
  const activeFunds = workspace.funds.filter((fund) => fund.active);
  const billingSuggestionByEntry = new Map(
    billingSuggestions.map((suggestion) => [
      suggestion.entry_id,
      suggestion.allocations,
    ]),
  );
  const fundAllocationHref = (page: number) => {
    const params = new URLSearchParams();
    if (cutover) params.set('cutover', cutover);
    params.set('allocationPage', String(page));
    return `/admin/expenses/funds?${params}`;
  };
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      <span id="fund-activity" />
      <Card
        title={t('Accounts Entries and Fund Allocations')}
        description={t(
          'Each confirmed split equals the original Accounts entry, including Unallocated.',
        )}
      >
        {activity.entries.length ? (
          <ul className="grid gap-space-3">
            {activity.entries.map((entry) => (
              <li
                key={entry.entry_id}
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
              >
                <p className="flex flex-wrap justify-between gap-space-2 text-body-strong">
                  <span>
                    {localizedFundDate(entry.entry_date, locale)} ·{' '}
                    {entry.counterparty}
                  </span>
                  <span>
                    {entry.direction === 'in' ? '+' : '−'}
                    {formatLocalizedCurrency(entry.amount_paise, locale)}
                  </span>
                </p>
                <p className="text-caption text-ink-muted">
                  {t('Voucher')} {entry.voucher_no}
                  {entry.category_name ? ` · ${entry.category_name}` : ''}
                  {entry.income_kind
                    ? ` · ${t(
                        entry.income_kind === 'donation'
                          ? 'Donation'
                          : entry.income_kind === 'interest'
                            ? 'Interest'
                            : 'Other income',
                      )}`
                    : ''}
                </p>
                {entry.month_closed ? (
                  <p className="text-caption text-warning">
                    {t('Month closed; reopen it before changing allocations.')}
                  </p>
                ) : null}
                {entry.allocations.length ? (
                  <>
                    <ul className="grid gap-space-1 text-caption">
                      {entry.allocations.map((allocation) => (
                        <li
                          key={allocation.fund_id ?? 'unallocated'}
                          className="flex flex-wrap justify-between gap-space-2"
                        >
                          <span>
                            {allocation.fund_name ?? t('Unallocated')}
                          </span>
                          <span>
                            {formatLocalizedCurrency(
                              allocation.amount_paise,
                              locale,
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {entry.source === 'reversal' ? (
                      <p className="text-caption text-ink-muted">
                        {t('This reversal follows the original allocation.')}
                      </p>
                    ) : workspace.can_manage && !entry.month_closed ? (
                      <details>
                        <summary className="min-h-12 cursor-pointer content-center">
                          {t('Correct Allocation')}
                        </summary>
                        <div className="mt-space-3">
                          <ExpenseFundAllocationCorrectionForm
                            key={`${entry.entry_id}:${entry.allocations
                              .map(
                                (allocation) =>
                                  `${allocation.fund_id ?? 'unallocated'}:${allocation.amount_paise}`,
                              )
                              .join(':')}`}
                            entry={entry}
                            funds={activeFunds}
                          />
                        </div>
                      </details>
                    ) : null}
                  </>
                ) : workspace.can_manage && !entry.month_closed ? (
                  <details>
                    <summary className="min-h-12 cursor-pointer content-center">
                      {entry.suggested_fund_id
                        ? t('Review Suggested Allocation')
                        : t('Set Fund Allocation')}
                    </summary>
                    <div className="mt-space-3">
                      <ExpenseFundAllocationForm
                        key={`${entry.entry_id}:${entry.suggested_fund_id ?? 'none'}`}
                        entry={entry}
                        funds={activeFunds}
                        suggestedAllocations={
                          billingSuggestionByEntry.get(entry.entry_id) ??
                          undefined
                        }
                      />
                    </div>
                  </details>
                ) : (
                  <p className="text-caption text-ink-muted">
                    {t('Not confirmed; currently Unallocated.')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('No Accounts entries are available for allocation yet.')}</p>
        )}
        <ExpensePager
          page={allocationPage}
          total={activity.entries_total}
          pageSize={EXPENSE_PAGE_SIZE}
          href={fundAllocationHref}
          label={t('Fund Allocation Pages')}
          locale={locale}
        />
      </Card>
    </>
  );
}
