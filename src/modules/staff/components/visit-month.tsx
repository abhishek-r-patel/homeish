// Manage one flat's helper dates, gate-day preview and manual service history.
'use client';

import {
  endStaffPeriodAction,
  flagStaffGateErrorAction,
  markStaffGateDaysAction,
  pauseStaffPeriodAction,
  saveStaffPeriodAction,
  setStaffServiceDayAction,
} from '@/app/(resident)/staff/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type {
  staffGateDaysPreviewSchema,
  staffVisitMonthSchema,
  staffPeriodSchema,
} from '@/modules/staff/schemas/cover';
import type { z } from 'zod';
import { StaffActionForm } from './action-form';

type Period = z.infer<typeof staffPeriodSchema>;
type VisitMonth = z.infer<typeof staffVisitMonthSchema>;
type GatePreview = z.infer<typeof staffGateDaysPreviewSchema>;

function PeriodForm({ period }: { period: Period }) {
  const { translate: t } = useUiTranslator();
  return (
    <details className="rounded-md border border-rule p-space-3">
      <summary className="min-h-12 cursor-pointer content-center text-body-strong">
        {t('Usual visit dates')}
      </summary>
      <StaffActionForm
        action={saveStaffPeriodAction}
        className="mt-space-3 grid gap-space-3"
        input={(form) => ({
          periodId: period.id,
          linkId: period.link_id,
          arrangement: form.get('arrangement'),
          startDate: form.get('startDate'),
          endDate: form.get('endDate') || null,
          weekdays: form.getAll('weekdays').map(Number),
          startsAt: form.get('startsAt') || null,
          endsAt: form.get('endsAt') || null,
          expectedVersion: period.version,
        })}
        submitLabel={t('Save Usual Visits')}
        submitVariant="secondary"
      >
        <label className="grid gap-space-1 text-caption">
          {t('Arrangement')}
          <select
            className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
            defaultValue={period.arrangement}
            name="arrangement"
          >
            <option value="regular">{t('Regular')}</option>
            <option value="temporary">{t('Temporary')}</option>
          </select>
        </label>
        <div className="grid gap-space-3 medium:grid-cols-2">
          <label className="grid gap-space-1 text-caption">
            {t('Starts on')}
            <input
              className="min-h-12 rounded-md border border-rule px-space-3"
              defaultValue={period.start_date}
              name="startDate"
              type="date"
            />
          </label>
          <label className="grid gap-space-1 text-caption">
            {t('Ends on (Optional)')}
            <input
              className="min-h-12 rounded-md border border-rule px-space-3"
              defaultValue={period.end_date ?? ''}
              name="endDate"
              type="date"
            />
          </label>
          <label className="grid gap-space-1 text-caption">
            {t('Usual start time (Optional)')}
            <input
              className="min-h-12 rounded-md border border-rule px-space-3"
              defaultValue={period.starts_at?.slice(0, 5) ?? ''}
              name="startsAt"
              type="time"
            />
          </label>
          <label className="grid gap-space-1 text-caption">
            {t('Usual end time (Optional)')}
            <input
              className="min-h-12 rounded-md border border-rule px-space-3"
              defaultValue={period.ends_at?.slice(0, 5) ?? ''}
              name="endsAt"
              type="time"
            />
          </label>
        </div>
        <fieldset className="grid gap-space-2">
          <legend className="text-caption font-semibold">
            {t('Usual weekdays')}
          </legend>
          <div className="flex flex-wrap gap-space-3">
            {[
              ['1', t('Monday')],
              ['2', t('Tuesday')],
              ['3', t('Wednesday')],
              ['4', t('Thursday')],
              ['5', t('Friday')],
              ['6', t('Saturday')],
              ['7', t('Sunday')],
            ].map(([value, label]) => (
              <label
                className="flex min-h-11 items-center gap-space-2 text-caption"
                key={value}
              >
                <input
                  defaultChecked={period.weekdays.includes(Number(value))}
                  name="weekdays"
                  type="checkbox"
                  value={value}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </StaffActionForm>
    </details>
  );
}

function ManualServiceDay({
  period,
  today,
}: {
  period: Period;
  today: string;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <StaffActionForm
      action={setStaffServiceDayAction}
      className="grid gap-space-3 medium:grid-cols-[1fr_auto_auto]"
      input={(form) => ({
        periodId: period.id,
        serviceDate: form.get('serviceDate'),
        status: form.get('status'),
        expectedVersion: null,
      })}
      submitLabel={t('Save Flat Service Day')}
      submitVariant="secondary"
    >
      <label className="grid gap-space-1 text-caption">
        {t('Service date')}
        <input
          className="min-h-12 rounded-md border border-rule px-space-3"
          defaultValue={today}
          name="serviceDate"
          type="date"
        />
      </label>
      <label className="grid gap-space-1 text-caption">
        {t('Visits to my flat')}
        <select
          className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
          name="status"
        >
          <option value="visited">{t('Visited')}</option>
          <option value="did_not_visit">{t('Did Not Visit')}</option>
        </select>
      </label>
    </StaffActionForm>
  );
}

export function HouseholdHelperHistory({
  period,
  month,
  preview,
  today,
}: {
  period: Period;
  month: VisitMonth;
  preview: GatePreview;
  today: string;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <Card
      description={`${period.unit_label} · ${period.arrangement === 'temporary' ? t('Temporary') : t('Regular')}`}
      title={period.staff_name}
    >
      <div className="grid gap-space-4">
        {period.status !== 'ended' ? (
          <div className="flex flex-wrap gap-space-3">
            <a
              className="inline-flex min-h-12 items-center rounded-md border border-rule-strong px-space-4 text-body-strong"
              href={
                period.staff_phone ? `tel:${period.staff_phone}` : undefined
              }
            >
              {t('Call Helper')}
            </a>
            <span className="text-caption text-ink-muted">
              {t('Calling opens your phone dialler only after you tap.')}
            </span>
          </div>
        ) : (
          <p className="text-caption text-ink-muted">
            {t(
              'This arrangement has ended. Call and entry actions are unavailable.',
            )}
          </p>
        )}
        {period.status !== 'ended' ? <PeriodForm period={period} /> : null}
        <section
          aria-labelledby={`gate-${period.id}`}
          className="grid gap-space-2"
        >
          <h3 className="text-body-strong" id={`gate-${period.id}`}>
            {t('Gate Activity')}
          </h3>
          {month.visits.length ? (
            <ul className="grid gap-space-2">
              {month.visits.map((visit) => (
                <li className="text-caption text-ink-muted" key={visit.id}>
                  {t('Entered the society {time}', { time: visit.entry_at })}
                  {' · '}
                  {visit.exit_at
                    ? t('Exited {time}', { time: visit.exit_at })
                    : t('Exit pending')}
                  <StaffActionForm
                    action={flagStaffGateErrorAction}
                    className="mt-space-2 grid gap-space-2 medium:grid-cols-[1fr_auto]"
                    input={(form) => ({
                      periodId: period.id,
                      attendanceId: visit.id,
                      reason: form.get('reason'),
                    })}
                    submitLabel={t('Report Incorrect Entry')}
                    submitVariant="secondary"
                  >
                    <input
                      aria-label={t('What is incorrect about this gate entry?')}
                      className="min-h-12 rounded-md border border-rule px-space-3"
                      maxLength={500}
                      name="reason"
                      required
                    />
                  </StaffActionForm>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-caption text-ink-muted">
              {t('No gate entries are recorded for this month.')}
            </p>
          )}
        </section>
        <section className="grid gap-space-2">
          <h3 className="text-body-strong">{t('Visits to My Flat')}</h3>
          {month.service_days.length ? (
            <ul className="grid gap-space-1">
              {month.service_days.map((day) => (
                <li className="text-caption text-ink-muted" key={day.date}>
                  {day.date} ·{' '}
                  {t(day.status === 'visited' ? 'Visited' : 'Did Not Visit')}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-caption text-ink-muted">{t('Not Recorded')}</p>
          )}
          <ManualServiceDay period={period} today={today} />
        </section>
        {preview.days.some((day) => !day.already_recorded) ? (
          <StaffActionForm
            action={markStaffGateDaysAction}
            className="grid gap-space-3 rounded-md border border-rule p-space-3"
            input={(form) => ({
              periodId: period.id,
              month: preview.month,
              dates: form.getAll('gateDate'),
              previewVersion: preview.version,
            })}
            submitLabel={t('Mark Gate Days as Visited')}
          >
            <p className="text-caption text-ink-muted">
              {t(
                'Only blank eligible gate days are selected here. No entry does not mean absence.',
              )}
            </p>
            {preview.days.map((day) =>
              day.already_recorded ? (
                <p className="text-caption text-ink-muted" key={day.date}>
                  {day.date} · {t('Already Recorded')}
                </p>
              ) : (
                <label
                  className="flex min-h-12 items-center gap-space-3 rounded-sm border border-rule px-space-3"
                  key={day.date}
                >
                  <input name="gateDate" type="checkbox" value={day.date} />
                  {day.date} · {day.entry_count} {t('gate entries')}
                </label>
              ),
            )}
          </StaffActionForm>
        ) : null}
        {period.status !== 'ended' ? (
          <div className="grid gap-space-3 medium:grid-cols-2">
            <StaffActionForm
              action={pauseStaffPeriodAction}
              className="grid gap-space-3 rounded-md border border-rule p-space-3"
              input={(form) => ({
                periodId: period.id,
                startsOn: form.get('startsOn'),
                endsOn: form.get('endsOn') || null,
                reason: form.get('reason'),
              })}
              submitLabel={t('Pause Helper Access')}
              submitVariant="secondary"
            >
              <label className="grid gap-space-1 text-caption">
                {t('Pause from')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  name="startsOn"
                  type="date"
                />
              </label>
              <label className="grid gap-space-1 text-caption">
                {t('Resume on (Optional)')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  name="endsOn"
                  type="date"
                />
              </label>
              <label className="grid gap-space-1 text-caption">
                {t('Reason')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  maxLength={500}
                  name="reason"
                  required
                />
              </label>
            </StaffActionForm>
            <StaffActionForm
              action={endStaffPeriodAction}
              confirmMessage={t(
                'End this helper arrangement for this flat only?',
              )}
              input={() => ({
                periodId: period.id,
                endDate: today,
                expectedVersion: period.version,
              })}
              submitLabel={t('End Helper for This Flat')}
              submitVariant="destructive"
            >
              <span className="text-caption text-ink-muted">
                {t(
                  'Earlier eligible history stays available within retention.',
                )}
              </span>
            </StaffActionForm>
          </div>
        ) : null}
        <a
          className="min-h-12 content-center text-body-strong text-brand underline-offset-4 hover:underline"
          href={`/api/staff/visits?periodId=${period.id}&month=${preview.month}`}
        >
          {t('Download own-flat CSV')}
        </a>
      </div>
    </Card>
  );
}
