// Review month exceptions, financial years and deliberate resident release.
'use client';

import { useId } from 'react';
import { Banner } from '@/components/ui/feedback';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { StatTile } from '@/components/ui/record-display';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import {
  publishExpenseReviewAction,
  reviewExpenseYearAction,
  withdrawExpenseReviewAction,
} from '@/modules/expense/actions/period-actions';
import type {
  ExpenseCloseChecks,
  ExpenseCloseReview,
} from '@/modules/expense/schemas/close-review';
import { ExpenseMonthCloseForm } from './period-forms';

type Release = {
  id: string;
  review_id: string;
  review_revision: number;
  financial_year_start: string;
  receipts_paise: number;
  spending_paise: number;
  net_movement_paise: number;
  withdrawn_at: string | null;
  withdrawal_reason: string | null;
};

function residentTotals(review: ExpenseCloseReview) {
  const totals = review.frozen_inputs.resident_totals;
  if (!totals || typeof totals !== 'object' || Array.isArray(totals))
    return null;
  const candidate = totals as Record<string, unknown>;
  const receipts = Number(candidate.receipts_paise);
  const spending = Number(candidate.spending_paise);
  const net = Number(candidate.net_movement_paise);
  return [receipts, spending, net].every(Number.isSafeInteger)
    ? {
        receipts_paise: receipts,
        spending_paise: spending,
        net_movement_paise: net,
      }
    : null;
}

export function CloseReview({
  month,
  checks,
  reviews,
  releases,
  canManage,
  financialYearStart,
  yearAction = reviewExpenseYearAction,
  publishAction = publishExpenseReviewAction,
  withdrawAction = withdrawExpenseReviewAction,
}: {
  month: string;
  checks: ExpenseCloseChecks;
  reviews: readonly ExpenseCloseReview[];
  releases: readonly Release[];
  canManage: boolean;
  financialYearStart: string;
  yearAction?: ModuleFormAction;
  publishAction?: ModuleFormAction;
  withdrawAction?: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const money = (value: number | null) =>
    value === null
      ? t('Not available')
      : formatLocalizedCurrency(value, locale ?? 'en');
  const latestYear = reviews.find(
    (review) =>
      review.review_kind === 'year' &&
      review.financial_year_start === financialYearStart &&
      review.invalidated_at === null,
  );
  const yearTotals = latestYear ? residentTotals(latestYear) : null;
  return (
    <div className="grid min-w-0 gap-space-5">
      <p className="text-caption text-ink-muted">
        {t(
          'Review is not a certification. Closing explains frozen differences without creating a new lock or accounting model.',
        )}
      </p>
      <Banner
        tone={checks.exceptions.length ? 'warning' : 'success'}
        title={
          checks.month_closed
            ? t('Month Closed — Review Recorded Separately')
            : t('Month Close Review')
        }
      >
        {checks.exceptions.length
          ? t(
              '{count} unresolved differences need an explanation. Pending expense approvals still block closure.',
              { count: checks.exceptions.length },
            )
          : t('No unresolved differences are shown for this month.')}
      </Banner>

      <div className="grid min-w-0 gap-space-3 medium:grid-cols-2 wide:grid-cols-4">
        <StatTile
          label={t('Applicable Accounts')}
          value={String(checks.accounts.length)}
        />
        <StatTile
          label={t('Unresolved Differences')}
          value={String(checks.exceptions.length)}
        />
        <StatTile
          label={t('Unpaid Suppliers')}
          value={money(checks.unpaid_suppliers.amount_paise)}
        />
        <StatTile
          label={t('Cash Count')}
          value={
            checks.cash.latest_difference_paise === null
              ? t(checks.cash.availability)
              : money(checks.cash.latest_difference_paise)
          }
        />
      </div>

      <div className="grid gap-space-3">
        <h3 className="font-semibold">{t('Accounts and Source Checks')}</h3>
        <ul className="grid min-w-0 gap-space-2">
          {checks.accounts.map((account) => (
            <li
              className="flex flex-wrap justify-between gap-space-2 rounded-md border border-rule p-space-3"
              key={account.account_id}
            >
              <span>
                {account.account} · {t(account.account_type)}
              </span>
              <span>
                {account.account_type === 'bank'
                  ? `${t('Books')} ${money(account.book_balance_paise)} · ${t('Bank')} ${money(account.bank_balance_paise)} · ${t('Difference')} ${money(account.difference_paise)}`
                  : money(account.book_balance_paise)}
              </span>
            </li>
          ))}
        </ul>
        {checks.opening_checks.length ? (
          <ul className="grid min-w-0 gap-space-2">
            {checks.opening_checks.map((opening) => (
              <li
                className="rounded-md border border-rule p-space-3"
                key={opening.account_id}
              >
                {t('Opening Check')} · {opening.account} · {t('Previous close')}{' '}
                {money(opening.previous_closing_paise)} · {t('Current open')}{' '}
                {money(opening.current_opening_paise)} · {t('Difference')}{' '}
                {money(opening.difference_paise)}
              </li>
            ))}
          </ul>
        ) : null}
        <dl className="grid min-w-0 gap-space-2 medium:grid-cols-2">
          <div className="rounded-md border border-rule p-space-3">
            <dt className="font-semibold">{t('Advances')}</dt>
            <dd>
              {t(checks.advances.availability)} ·{' '}
              {money(checks.advances.amount_paise)}
            </dd>
          </div>
          <div className="rounded-md border border-rule p-space-3">
            <dt className="font-semibold">{t('Held Deposits')}</dt>
            <dd>
              {t(checks.held_deposits.availability)} ·{' '}
              {money(checks.held_deposits.amount_paise)}
            </dd>
          </div>
          <div className="rounded-md border border-rule p-space-3">
            <dt className="font-semibold">{t('Funds')}</dt>
            <dd>
              {t(checks.funds.availability)}
              {checks.funds.exception_count === null
                ? ''
                : ` · ${checks.funds.exception_count} ${t('exceptions')}`}
            </dd>
          </div>
        </dl>
      </div>

      {checks.exceptions.length ? (
        <ul className="grid gap-space-2" role="list">
          {checks.exceptions.map((exception, index) => (
            <li
              className="rounded-md border border-warning p-space-3"
              key={`${exception.code}-${index}`}
            >
              <strong>{t(exception.label)}</strong>
              {exception.amount_paise === undefined
                ? null
                : ` · ${money(exception.amount_paise)}`}
            </li>
          ))}
        </ul>
      ) : null}

      {canManage && !checks.month_closed ? (
        <div className="rounded-md border border-rule p-space-3">
          <h3 className="mb-space-3 font-semibold">
            {t('Review and Close Month')}
          </h3>
          <ExpenseMonthCloseForm month={month} />
        </div>
      ) : null}

      <div className="grid min-w-0 gap-space-4">
        <h3 className="font-semibold">{t('Financial Year Review')}</h3>
        {canManage ? (
          <ModuleActionForm
            action={yearAction}
            idempotent
            submitLabel={t('Review Financial Year')}
            confirmMessage={t(
              'Review this April–March year from every closed applicable month? This does not lock the year or certify the accounts.',
            )}
            confirmVariant="primary"
            input={(data) => ({
              financialYearStart,
              explanation: data.get('yearExplanation') ?? '',
            })}
          >
            <TextInput
              id={`${id}-year`}
              label={t('Financial Year')}
              value={financialYearStart}
              readOnly
            />
            <TextAreaInput
              id={`${id}-year-explanation`}
              label={t('Explanation for Remaining Year Exceptions (if any)')}
              name="yearExplanation"
              maxLength={1000}
            />
          </ModuleActionForm>
        ) : null}
        {latestYear ? (
          <div className="grid gap-space-3 rounded-md border border-rule p-space-3">
            <p>
              <strong>{t(latestYear.status)}</strong> · {t('Revision')}{' '}
              {latestYear.revision}
            </p>
            {latestYear.invalidated_at ? (
              <p>{t('This review was invalidated by a later reopening.')}</p>
            ) : null}
            {yearTotals ? (
              <>
                <div className="grid gap-space-3 medium:grid-cols-3">
                  <StatTile
                    label={t('Society Receipts')}
                    value={money(yearTotals.receipts_paise)}
                  />
                  <StatTile
                    label={t('Society Spending')}
                    value={money(yearTotals.spending_paise)}
                  />
                  <StatTile
                    label={t('Net Movement')}
                    value={money(yearTotals.net_movement_paise)}
                  />
                </div>
                <p className="text-caption text-ink-muted">
                  {t(
                    'These are the exact three totals that active residents would see. Names, free text, flat balances and bank identifiers are never included.',
                  )}
                </p>
                {canManage ? (
                  <ModuleActionForm
                    action={publishAction}
                    idempotent
                    submitLabel={t('Publish These Resident Totals')}
                    confirmMessage={t(
                      'Publish only these three society totals to active residents under Budget sharing?',
                    )}
                    confirmVariant="primary"
                    input={() => ({
                      reviewId: latestYear.id,
                      reviewRevision: latestYear.revision,
                    })}
                  >
                    {null}
                  </ModuleActionForm>
                ) : null}
              </>
            ) : (
              <p role="alert">
                {t('The resident totals could not be previewed.')}
              </p>
            )}
          </div>
        ) : (
          <p>{t('No current financial year review.')}</p>
        )}
      </div>

      <div className="grid gap-space-3">
        <h3 className="font-semibold">{t('Review and Publication History')}</h3>
        {reviews.length === 0 ? (
          <p>{t('No close reviews yet.')}</p>
        ) : (
          <ul className="grid gap-space-2">
            {reviews.map((review) => (
              <li
                className="rounded-md border border-rule p-space-3"
                key={`${review.id}-${review.revision}`}
              >
                <p className="font-semibold">
                  {review.period_start} · {t(review.review_kind)} ·{' '}
                  {t(review.status)} · {t('Revision')} {review.revision}
                </p>
                <p className="text-caption text-ink-muted">
                  {review.invalidated_at
                    ? `${t('Invalidated')}: ${review.invalidation_reason ?? ''}`
                    : `${t('Reviewed by')} ${review.reviewed_by}`}
                </p>
                {canManage ? (
                  <div className="mt-space-2 flex flex-wrap gap-space-3">
                    <a
                      className="text-brand underline"
                      href={`/api/expense/export?report=review&reviewId=${review.id}&format=pdf`}
                    >
                      {t('Private Review PDF')}
                    </a>
                    <a
                      className="text-brand underline"
                      href={`/api/expense/export?report=review&reviewId=${review.id}&format=csv`}
                    >
                      {t('Review CSV Schedule')}
                    </a>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {releases.map((release) => (
          <details
            className="rounded-md border border-rule p-space-3"
            key={release.id}
          >
            <summary className="min-h-12 cursor-pointer content-center">
              {release.financial_year_start} · {t('Revision')}{' '}
              {release.review_revision} ·{' '}
              {release.withdrawn_at ? t('Withdrawn') : t('Published')}
            </summary>
            {release.withdrawal_reason ? (
              <p>{release.withdrawal_reason}</p>
            ) : canManage ? (
              <ModuleActionForm
                action={withdrawAction}
                submitLabel={t('Withdraw Resident Totals')}
                confirmReason={{
                  field: 'reason',
                  label: t('Reason for Withdrawal'),
                  maxLength: 1000,
                }}
                input={(data) => ({
                  releaseId: release.id,
                  reason: data.get('reason'),
                })}
              >
                {null}
              </ModuleActionForm>
            ) : null}
          </details>
        ))}
      </div>
    </div>
  );
}
