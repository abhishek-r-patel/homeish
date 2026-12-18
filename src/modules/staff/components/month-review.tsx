// Review blockers, sign or reopen a P71A monthly staff statement.
'use client';

import {
  decideStaffDisputeAction,
  recordNoWorkExpectedAction,
  reopenStaffMonthAction,
  signStaffMonthAction,
} from '@/app/(admin)/admin/staff/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type { staffMonthReviewSchema } from '@/modules/staff/schemas/cover';
import type { z } from 'zod';
import { StaffActionForm } from './action-form';

type Review = z.infer<typeof staffMonthReviewSchema>;

export function MonthReview({ review }: { review: Review }) {
  const { translate: t } = useUiTranslator();
  const blockers =
    review.missing_shifts.length +
    review.open_disputes.length +
    review.unconfigured_dates.length;
  const unconfiguredByStaff = Object.values(
    review.unconfigured_dates.reduce<
      Record<
        string,
        {
          staffId: string;
          staffName: string;
          dates: string[];
        }
      >
    >((groups, date) => {
      const group = (groups[date.staff_id] ??= {
        staffId: date.staff_id,
        staffName: date.staff_name,
        dates: [],
      });
      group.dates.push(date.date);
      return groups;
    }, {}),
  );
  return (
    <Card
      description={t(
        'A signed month locks detailed shifts. Missing hours stay Unknown, not zero.',
      )}
      title={t('Monthly Staff Statement')}
    >
      <div className="grid gap-space-4">
        <div className="flex flex-wrap items-center gap-space-3">
          <span className="rounded-full bg-brand-tint px-space-3 py-space-1 text-caption font-semibold text-brand">
            {review.version ? t(review.version.status) : t('Draft')}
          </span>
          <span className="text-caption text-ink-muted">
            {review.present_shifts} / {review.total_shifts}{' '}
            {t('present shifts')}
          </span>
        </div>
        {review.missing_shifts.length ? (
          <section className="grid gap-space-2">
            <h3 className="text-body-strong">{t('Missing shift actuals')}</h3>
            <ul className="grid gap-space-1">
              {review.missing_shifts.map((shift) => (
                <li className="text-caption text-warning" key={shift.shift_id}>
                  {shift.staff_name} · {shift.starts_at}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {review.open_disputes.length ? (
          <section className="grid gap-space-2">
            <h3 className="text-body-strong">
              {t('Open attendance disputes')}
            </h3>
            <ul className="grid gap-space-1">
              {review.open_disputes.map((query) => (
                <li className="grid gap-space-2" key={query.query_id}>
                  <p className="text-caption text-warning">
                    {query.staff_name} · {query.reason}
                  </p>
                  {review.can_sign ? (
                    <StaffActionForm
                      action={decideStaffDisputeAction}
                      input={(form) => ({
                        queryId: query.query_id,
                        resolution: form.get('resolution'),
                      })}
                      submitLabel={t('Resolve Discrepancy')}
                      submitVariant="secondary"
                    >
                      <input
                        aria-label={t('Discrepancy resolution')}
                        className="min-h-12 rounded-md border border-rule px-space-3"
                        maxLength={500}
                        name="resolution"
                        required
                      />
                    </StaffActionForm>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {review.outstanding_rest.length ? (
          <section className="grid gap-space-2">
            <h3 className="text-body-strong">{t('Outstanding weekly rest')}</h3>
            <ul className="grid gap-space-1">
              {review.outstanding_rest.map((item) => (
                <li className="text-caption text-warning" key={item.staff_id}>
                  {item.staff_name} · {item.weeks}{' '}
                  {t('week(s) since {date}', { date: item.oldest_week })}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {review.unconfigured_dates.length ? (
          <section className="grid gap-space-2">
            <h3 className="text-body-strong">{t('Unconfigured dates')}</h3>
            <ul className="grid gap-space-1">
              {review.unconfigured_dates.slice(0, 20).map((date) => (
                <li
                  className="text-caption text-warning"
                  key={`${date.staff_id}-${date.date}`}
                >
                  {date.staff_name} · {date.date}
                </li>
              ))}
            </ul>
            {review.can_sign
              ? unconfiguredByStaff.map((group) => (
                  <StaffActionForm
                    action={recordNoWorkExpectedAction}
                    className="grid gap-space-3 medium:grid-cols-[1fr_auto]"
                    input={(form) => ({
                      staffId: group.staffId,
                      dates: group.dates,
                      reason: form.get('reason'),
                    })}
                    key={group.staffId}
                    submitLabel={t('Record No Work Expected for {name}', {
                      name: group.staffName,
                    })}
                    submitVariant="secondary"
                  >
                    <label className="grid gap-space-1 text-caption">
                      {t('Reason for all listed unconfigured dates')}
                      <input
                        className="min-h-12 rounded-md border border-rule px-space-3"
                        maxLength={500}
                        name="reason"
                        required
                      />
                    </label>
                  </StaffActionForm>
                ))
              : null}
          </section>
        ) : null}
        {blockers === 0 ? (
          <p className="text-caption text-ink-muted">
            {t('No blocking shifts or disputes remain.')}
          </p>
        ) : (
          <p className="text-caption text-warning" role="status">
            {t('{count} month checks remain before sign-off.', {
              count: blockers,
            })}
          </p>
        )}
        {review.can_sign && review.version?.status !== 'signed' ? (
          <StaffActionForm
            action={signStaffMonthAction}
            className="inline-grid justify-items-start"
            confirmMessage={t(
              'Sign this complete month and lock its detailed statement?',
            )}
            input={() => ({ month: review.month })}
            submitLabel={t('Sign Month')}
          >
            <span className="text-caption text-ink-muted">
              {t(
                'Available only after month-end and all blocking checks finish.',
              )}
            </span>
          </StaffActionForm>
        ) : null}
        {review.can_sign && review.version?.status === 'signed' ? (
          <div className="grid gap-space-3">
            <a
              className="min-h-12 content-center text-body-strong text-brand underline-offset-4 hover:underline"
              href={`/api/staff/statement?version=${review.version.id}`}
            >
              {t('Download Signed Staff Statement')}
            </a>
            <StaffActionForm
              action={reopenStaffMonthAction}
              className="grid max-w-xl gap-space-3"
              input={(form) => ({
                monthVersionId: review.version!.id,
                reason: form.get('reason'),
              })}
              submitLabel={t('Reopen Month')}
              submitVariant="secondary"
            >
              <label className="grid gap-space-1 text-caption">
                {t('Reopen reason')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  maxLength={500}
                  name="reason"
                  required
                />
              </label>
            </StaffActionForm>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
