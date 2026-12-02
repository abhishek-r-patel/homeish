// Render P40 Accounts entries and their confirmed fund-allocation details.
import { Card } from '@/components/ui/data-display';
import { ExpensePager } from '@/modules/expense/components/nav';
import { ExpenseFundAllocationForm } from '@/modules/expense/components/fund-allocation-forms';
import { ExpenseFundAllocationCorrectionForm } from '@/modules/expense/components/fund-correction-forms';
import type {
  ExpenseFundActivity,
  ExpenseFundBillingSuggestions,
  ExpenseFunds,
} from '@/modules/expense/components/fund-section-types';
import { localizedFundDate } from '@/modules/expense/components/fund-display';
import { EXPENSE_PAGE_SIZE } from '@/modules/expense/server/operation-context';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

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
        title={t('Accounts entries and fund allocations')}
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
                        <summary className="cursor-pointer">
                          {t('Correct allocation')}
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
                    <summary className="cursor-pointer">
                      {entry.suggested_fund_id
                        ? t('Review suggested allocation')
                        : t('Set fund allocation')}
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
          label={t('Fund allocation pages')}
          locale={locale}
        />
      </Card>
    </>
  );
}
