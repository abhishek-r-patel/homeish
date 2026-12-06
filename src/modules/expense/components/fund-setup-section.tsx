// Render P40 fund names, opening review and tracking activation.
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import {
  formatLocalizedCurrency,
  formatLocalizedDateTime,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import { ExpenseFundOpeningCorrectionForm } from '@/modules/expense/components/fund-correction-forms';
import {
  fundFieldClass,
  localizedFundDate,
} from '@/modules/expense/components/fund-display';
import type { ExpenseFunds } from '@/modules/expense/components/fund-section-types';
import {
  ExpenseFundActivationForm,
  ExpenseFundForm,
} from '@/modules/expense/components/fund-setup-forms';
import Link from 'next/link';

export function FundSetupSection({
  locale,
  workspace,
}: {
  locale: Locale;
  workspace: ExpenseFunds;
}) {
  const activeFunds = workspace.funds.filter((fund) => fund.active);
  const opening = workspace.opening;
  const preview = workspace.preview;
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      <Card
        title={t('Repair Forecast')}
        description={t(
          'Estimate major repairs over the next ten financial years without creating a levy, bill or approval.',
        )}
      >
        <Link
          className="text-brand underline"
          href="/admin/expenses/funds/forecast"
        >
          {t('Open Repair Forecast')}
        </Link>
      </Card>

      <Card
        title={t('Fund Names')}
        description={t(
          'Deactivate a fund instead of deleting it after the fund has been used.',
        )}
      >
        {workspace.funds.length ? (
          <div className="grid gap-space-3">
            {workspace.funds.map((fund) =>
              workspace.can_manage ? (
                <details
                  key={fund.id}
                  className="rounded-md border border-rule p-space-3"
                >
                  <summary className="min-h-12 cursor-pointer content-center">
                    {fund.name}
                    {fund.active ? '' : ` ${t('(inactive)')}`}
                  </summary>
                  <div className="mt-space-3">
                    <ExpenseFundForm key={fund.updated_at} fund={fund} />
                  </div>
                </details>
              ) : (
                <p
                  key={fund.id}
                  className="rounded-md border border-rule p-space-3"
                >
                  {fund.name}
                  {fund.active ? '' : ` ${t('(inactive)')}`}
                </p>
              ),
            )}
          </div>
        ) : (
          <p>{t('No funds have been named yet.')}</p>
        )}
        {workspace.can_manage ? (
          <details className="mt-space-3 rounded-md border border-rule p-space-3">
            <summary className="min-h-12 cursor-pointer content-center">
              {t('Add Fund')}
            </summary>
            <div className="mt-space-3">
              <ExpenseFundForm />
            </div>
          </details>
        ) : null}
      </Card>

      {opening ? (
        <Card
          title={t('Fund Tracking Active')}
          description={t(
            'The opening remains a snapshot of Accounts. Later changes will be reviewed in the next fund activity slice.',
          )}
        >
          {opening.review_required ? (
            <Banner title={t('Opening Needs Review')} tone="danger">
              <p>
                {t(
                  'An Accounts change happened before the cutover. Review the new total and re-confirm the opening before relying on fund figures.',
                )}
              </p>
              <ul className="mt-space-2 list-disc pl-space-5">
                {opening.review_reasons.map((reason) => (
                  <li key={reason}>
                    {t(
                      reason === 'previous_month_reopened'
                        ? 'The previous month was reopened.'
                        : reason === 'accounts_total_changed'
                          ? 'The Accounts opening total changed.'
                          : reason === 'backdated_entry_added'
                            ? 'A backdated Accounts entry was added.'
                            : 'An account opening date or balance changed.',
                    )}
                  </li>
                ))}
              </ul>
            </Banner>
          ) : null}
          <dl className="grid gap-space-3 medium:grid-cols-2">
            <div>
              <dt className="text-caption text-ink-muted">{t('Cutover')}</dt>
              <dd>{localizedFundDate(opening.cutover_on, locale)}</dd>
            </div>
            <div>
              <dt className="text-caption text-ink-muted">
                {t('Accounts Total')}
              </dt>
              <dd>
                {formatLocalizedCurrency(opening.accounts_total_paise, locale)}
              </dd>
            </div>
            <div>
              <dt className="text-caption text-ink-muted">
                {t('Allocated to Funds')}
              </dt>
              <dd>
                {formatLocalizedCurrency(opening.allocated_total_paise, locale)}
              </dd>
            </div>
            <div>
              <dt className="text-caption text-ink-muted">
                {t('Unallocated')}
              </dt>
              <dd>
                {formatLocalizedCurrency(opening.unallocated_paise, locale)}
              </dd>
            </div>
          </dl>
          <ul className="mt-space-4 grid gap-space-2">
            {opening.allocations.map((allocation) => (
              <li
                key={allocation.fund_id}
                className="flex flex-wrap justify-between gap-space-2 rounded-md border border-rule p-space-3"
              >
                <span>{allocation.fund_name}</span>
                <span className="font-semibold">
                  {formatLocalizedCurrency(allocation.amount_paise, locale)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-space-4 text-caption text-ink-muted">
            {t('Warning acknowledged by {name} on {date}.', {
              name: opening.activated_by_name ?? t('an administrator'),
              date: formatLocalizedDateTime(
                new Date(opening.activated_at),
                locale,
              ),
            })}
          </p>
          {workspace.can_manage ? (
            <details className="mt-space-4 rounded-md border border-rule p-space-3">
              <summary className="min-h-12 cursor-pointer content-center">
                {opening.review_required
                  ? t('Review and Re-confirm Opening')
                  : t('Correct Opening Allocations')}
              </summary>
              <p className="mt-space-3 text-caption text-ink-muted">
                {t('Current Accounts total at the cutover: {amount}', {
                  amount: formatLocalizedCurrency(
                    opening.current_accounts_total_paise,
                    locale,
                  ),
                })}
              </p>
              <div className="mt-space-3">
                <ExpenseFundOpeningCorrectionForm
                  key={`${opening.reviewed_at}:${activeFunds
                    .map((fund) => fund.updated_at)
                    .join(':')}`}
                  funds={activeFunds}
                  accountsTotalPaise={opening.current_accounts_total_paise}
                  currentAllocations={opening.allocations}
                />
              </div>
            </details>
          ) : null}
        </Card>
      ) : (
        <Card
          title={t('Activate Fund Tracking')}
          description={t(
            'Choose a cutover after a closed month. The opening uses every Accounts balance at the end of the previous day.',
          )}
        >
          {workspace.eligible_cutovers.length ? (
            <form method="get" className="grid gap-space-3 medium:grid-cols-2">
              <label className="grid gap-space-1">
                {t('Cutover')}
                <select
                  className={fundFieldClass}
                  defaultValue={preview?.cutover_on ?? ''}
                  name="cutover"
                >
                  {workspace.eligible_cutovers.map((cutover) => (
                    <option key={cutover} value={cutover}>
                      {localizedFundDate(cutover, locale)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="min-h-12 self-end rounded-md border border-rule-strong"
              >
                {t('Check Opening Total')}
              </button>
            </form>
          ) : (
            <Banner title={t('Close a Month First')} tone="warning">
              {t(
                'The month before the cutover must be closed in the Accounts reports.',
              )}
            </Banner>
          )}
          {preview ? (
            <div className="mt-space-4 grid gap-space-3">
              <div className="flex flex-wrap justify-between gap-space-2 rounded-md border border-rule p-space-3">
                <span>
                  {t('Accounts total at the end of {date}', {
                    date: localizedFundDate(preview.as_of, locale),
                  })}
                </span>
                <span className="font-semibold">
                  {formatLocalizedCurrency(
                    preview.accounts_total_paise,
                    locale,
                  )}
                </span>
              </div>
              {preview.accounts_total_paise < 0 ? (
                <Banner title={t('Accounts Total Is Negative')} tone="danger">
                  {t(
                    'Reconcile the Accounts balances before activating fund tracking. Normal Accounts posting remains available.',
                  )}
                </Banner>
              ) : null}
              {!activeFunds.length ? (
                <Banner title={t('Add an Active Fund')} tone="info">
                  {t('Name at least one active fund before activation.')}
                </Banner>
              ) : null}
              {workspace.can_manage &&
              preview.accounts_total_paise >= 0 &&
              activeFunds.length ? (
                <ExpenseFundActivationForm
                  key={`${preview.cutover_on}:${activeFunds
                    .map((fund) => fund.updated_at)
                    .join(':')}`}
                  funds={activeFunds}
                  cutoverOn={preview.cutover_on}
                  accountsTotalPaise={preview.accounts_total_paise}
                />
              ) : null}
            </div>
          ) : null}
        </Card>
      )}
    </>
  );
}
