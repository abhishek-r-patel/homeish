// Preview exact finite Away occurrences before one authoritative save.
'use client';
import { useId, useState } from 'react';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { useUiTranslator } from '@/components/ui/language';
import {
  awayCancelInputSchema,
  awayScheduleReviewInputSchema,
  awayScheduleReviewSchema,
  awayReturnInputSchema,
  awayReviewedScheduleInputSchema,
  type AwaySchedule,
  type AwayScheduleReview,
} from '@/core/away/schemas';
import { previewAwaySchedule } from '@/core/away/schedule';
import { localTimeToIso } from '@/lib/local-time';
import { Banner } from '@/components/ui/feedback';

export function AwayScheduleControls({
  unitId,
  timeZone,
  schedules,
  reviewAction,
  saveAction,
  cancelAction,
  returnAction,
}: {
  unitId: string;
  timeZone: string;
  schedules: readonly AwaySchedule[];
  reviewAction: ModuleFormAction;
  saveAction: ModuleFormAction;
  cancelAction: ModuleFormAction;
  returnAction: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [review, setReview] = useState<AwayScheduleReview | null>(null);
  const [repeatKind, setRepeatKind] = useState<
    'once' | 'weekly' | 'alternate_week' | 'monthly' | 'custom'
  >('once');
  const currentPeriods = schedules.flatMap((schedule) =>
    schedule.periods
      .filter(
        (period) => period.status === 'scheduled' || period.status === 'active',
      )
      .map(({ startsAt, endsAt }) => ({ startsAt, endsAt })),
  );

  function buildPeriods(form: FormData) {
    const monthlyMode =
      form.get('monthlyMode') === 'ordinal' ? 'ordinal' : 'day';
    return previewAwaySchedule({
      startDate: String(form.get('startDate') ?? ''),
      endDate: String(form.get('endDate') ?? ''),
      startsTime: String(form.get('startsTime') ?? ''),
      endsTime: String(form.get('endsTime') ?? ''),
      timeZone,
      repeatKind,
      weekdays: form.getAll('weekdays').map(Number),
      customDates: String(form.get('customDates') ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
      monthlyMode,
      monthlyOrdinal: Number(form.get('monthlyOrdinal') ?? 1) as
        1 | 2 | 3 | 4 | 5,
      monthlyWeekday: Number(form.get('monthlyWeekday') ?? 6),
      existingPeriods: currentPeriods,
      allowExtension: true,
    });
  }

  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Plan Away')}
        description={t(
          'Review exact society-local dates, overlap and the 90-day continuous limit before saving.',
        )}
      >
        <ModuleActionForm
          action={reviewAction}
          onSaved={(data) => setReview(awayScheduleReviewSchema.parse(data))}
          submitLabel={t('Review Exact Away Coverage')}
          input={(form) => {
            const draft = buildPeriods(form);
            return awayScheduleReviewInputSchema.parse({
              unitId,
              periods: draft.periods,
            });
          }}
        >
          <div
            className="grid gap-space-3 medium:grid-cols-2"
            onChange={() => setReview(null)}
          >
            <SelectInput
              id={`${id}-repeat`}
              name="repeatKind"
              label={t('Repeat')}
              options={[
                { value: 'once', label: t('One trip') },
                { value: 'weekly', label: t('Every week') },
                { value: 'alternate_week', label: t('Alternate weeks') },
                { value: 'monthly', label: t('Monthly day number') },
                { value: 'custom', label: t('Selected dates') },
              ]}
              onChange={(event) =>
                setRepeatKind(event.currentTarget.value as typeof repeatKind)
              }
              required
            />
            <TextInput
              id={`${id}-starts-time`}
              name="startsTime"
              type="time"
              label={t('Start time')}
              required
            />
            <TextInput
              id={`${id}-ends-time`}
              name="endsTime"
              type="time"
              label={t('End time')}
              required
            />
            <TextInput
              id={`${id}-start`}
              name="startDate"
              type="date"
              label={t('First date')}
              required
            />
            <TextInput
              id={`${id}-end`}
              name="endDate"
              type="date"
              label={t('Last date')}
              required
            />
            {repeatKind === 'monthly' ? (
              <>
                <SelectInput
                  id={`${id}-monthly-mode`}
                  name="monthlyMode"
                  label={t('Monthly pattern')}
                  options={[
                    { value: 'day', label: t('Same day number') },
                    {
                      value: 'ordinal',
                      label: t('Ordinal Saturday or Sunday'),
                    },
                  ]}
                  required
                />
                <SelectInput
                  id={`${id}-monthly-ordinal`}
                  name="monthlyOrdinal"
                  label={t('Monthly occurrence')}
                  options={[
                    { value: '1', label: t('First') },
                    { value: '2', label: t('Second') },
                    { value: '3', label: t('Third') },
                    { value: '4', label: t('Fourth') },
                    { value: '5', label: t('Last') },
                  ]}
                />
                <SelectInput
                  id={`${id}-monthly-weekday`}
                  name="monthlyWeekday"
                  label={t('Weekend day')}
                  options={[
                    { value: '6', label: t('Saturday') },
                    { value: '0', label: t('Sunday') },
                  ]}
                />
              </>
            ) : null}
          </div>
          <fieldset className="grid grid-cols-4 gap-space-2">
            <legend>{t('Weekly days')}</legend>
            {[
              ['1', t('Mon')],
              ['2', t('Tue')],
              ['3', t('Wed')],
              ['4', t('Thu')],
              ['5', t('Fri')],
              ['6', t('Sat')],
              ['0', t('Sun')],
            ].map(([value, label]) => (
              <label key={value} className="flex items-center gap-space-1">
                <input type="checkbox" name="weekdays" value={value} />
                {label}
              </label>
            ))}
          </fieldset>
          <TextAreaInput
            id={`${id}-custom`}
            name="customDates"
            label={t('Selected dates (YYYY-MM-DD, comma-separated)')}
          />
          <p className="text-caption text-ink-muted">
            {t('Society time zone')}: {timeZone}
          </p>
        </ModuleActionForm>
        {review ? (
          <div className="grid gap-space-4 border-t border-rule pt-space-4">
            <Banner
              tone={review.requiresExtension ? 'warning' : 'info'}
              title={
                review.requiresExtension
                  ? t('Reviewed extension required')
                  : t('Exact Away coverage reviewed')
              }
            >
              {t(
                '{count} continuous days; {visits} linked passes, {frequent} frequent visitors and {deliveries} pending deliveries.',
                {
                  count: review.continuousDays,
                  visits: review.sources.visitorPasses,
                  frequent: review.sources.frequentVisitors,
                  deliveries: review.sources.pendingDeliveries,
                },
              )}
            </Banner>
            <ul className="grid gap-space-1 text-caption">
              {review.periods.map((period, index) => (
                <li key={`${period.startsAt}-${index}`}>
                  {period.startsAt} → {period.endsAt}
                </li>
              ))}
            </ul>
            <ModuleActionForm
              action={saveAction}
              idempotent
              submitLabel={t('Confirm Away Schedule')}
              input={(form, clientRequestId) =>
                awayReviewedScheduleInputSchema.parse({
                  unitId,
                  repeatKind,
                  periods: review.periods,
                  reviewPurpose: form.get('reviewPurpose'),
                  previewFingerprint: review.fingerprint,
                  nobodyHomeConfirmed: form.get('nobodyHomeConfirmed') === 'on',
                  clientRequestId,
                  sourceDecisions: [
                    ...review.sourceOptions.visitorPasses.map((pass) => ({
                      sourceKind: 'visitor_pass' as const,
                      sourceId: pass.id,
                      decision: form.get(`source-${pass.id}`),
                      startsAt: review.periods[0]!.startsAt,
                      endsAt: review.periods.at(-1)!.endsAt,
                    })),
                    ...review.sourceOptions.frequentVisitors.map((visitor) => ({
                      sourceKind: 'frequent_visitor' as const,
                      sourceId: visitor.id,
                      decision: form.get(`source-${visitor.id}`),
                      startsAt: review.periods[0]!.startsAt,
                      endsAt: review.periods.at(-1)!.endsAt,
                    })),
                    ...review.sourceOptions.workerPasses.map((pass) => ({
                      sourceKind: 'worker_pass' as const,
                      sourceId: pass.id,
                      decision: form.get(`source-${pass.id}`),
                      startsAt: review.periods[0]!.startsAt,
                      endsAt: review.periods.at(-1)!.endsAt,
                    })),
                    ...review.sourceOptions.pendingDeliveries.map(
                      (delivery) => ({
                        sourceKind: 'delivery' as const,
                        sourceId: delivery.id,
                        decision: form.get(`source-${delivery.id}`),
                        startsAt: review.periods[0]!.startsAt,
                        endsAt: review.periods.at(-1)!.endsAt,
                      }),
                    ),
                  ],
                })
              }
            >
              <label className="flex min-h-12 items-center gap-space-2">
                <input name="nobodyHomeConfirmed" type="checkbox" required />
                {t('Nobody will be home for these exact periods')}
              </label>
              {review.sourceOptions.visitorPasses.map((pass) => (
                <SelectInput
                  id={`${id}-source-${pass.id}`}
                  key={pass.id}
                  label={t('Visitor pass: {name}', { name: pass.name })}
                  name={`source-${pass.id}`}
                  defaultValue="block"
                  options={[
                    { value: 'keep', label: t('Keep during Away') },
                    { value: 'cancel', label: t('Cancel permanently') },
                    { value: 'block', label: t('Block only during Away') },
                  ]}
                  required
                />
              ))}
              {review.sourceOptions.frequentVisitors.map((visitor) => (
                <SelectInput
                  id={`${id}-source-${visitor.id}`}
                  key={visitor.id}
                  label={t('Frequent visitor: {name}', { name: visitor.name })}
                  name={`source-${visitor.id}`}
                  defaultValue="block"
                  options={[
                    { value: 'keep', label: t('Keep during Away') },
                    { value: 'cancel', label: t('Cancel permanently') },
                    { value: 'block', label: t('Block only during Away') },
                  ]}
                  required
                />
              ))}
              {review.sourceOptions.workerPasses.map((pass) => (
                <SelectInput
                  id={`${id}-source-${pass.id}`}
                  key={pass.id}
                  label={t('Repair or permit worker: {name}', {
                    name: pass.name,
                  })}
                  name={`source-${pass.id}`}
                  defaultValue="block"
                  options={[
                    { value: 'keep', label: t('Keep during Away') },
                    { value: 'cancel', label: t('Cancel permanently') },
                    { value: 'block', label: t('Block only during Away') },
                  ]}
                  required
                />
              ))}
              {review.sourceOptions.pendingDeliveries.map((delivery) => (
                <SelectInput
                  id={`${id}-source-${delivery.id}`}
                  key={delivery.id}
                  label={t('Pending delivery: {name}', { name: delivery.name })}
                  name={`source-${delivery.id}`}
                  defaultValue="wait"
                  options={[
                    { value: 'wait', label: t('Wait while courier holds it') },
                    { value: 'return', label: t('Return with courier') },
                    {
                      value: 'desk',
                      label: t('Receive at verified desk only'),
                    },
                  ]}
                  required
                />
              ))}
              <SelectInput
                id={`${id}-review-purpose`}
                name="reviewPurpose"
                label={t('Schedule decision')}
                defaultValue={review.requiresExtension ? 'extension' : 'new'}
                options={[
                  { value: 'new', label: t('New Away plan') },
                  {
                    value: 'extension',
                    label: t('Reviewed extension up to 90 days'),
                  },
                  { value: 'start_now', label: t('Start now') },
                  {
                    value: 'reconfirm',
                    label: t('Reconfirm after household change'),
                  },
                ]}
                required
              />
            </ModuleActionForm>
          </div>
        ) : null}
      </Card>
      <Card title={t('Away Schedules')}>
        {schedules.length ? (
          schedules.map((schedule) => (
            <section
              key={schedule.id}
              className="grid gap-space-3 rounded-md border border-rule p-space-4"
            >
              <p className="font-semibold">
                {t(schedule.repeatKind)} · {t(schedule.status)}
              </p>
              <ul className="grid gap-space-1 text-caption text-ink-muted">
                {schedule.periods.map((period) => (
                  <li key={period.id}>
                    {period.startsAt} → {period.endsAt} · {t(period.status)}
                  </li>
                ))}
              </ul>
              {schedule.status !== 'cancelled' &&
              schedule.status !== 'ended' ? (
                <>
                  <ModuleActionForm
                    action={returnAction}
                    submitLabel={t('Return Early')}
                    input={(form) =>
                      awayReturnInputSchema.parse({
                        scheduleId: schedule.id,
                        endsAt: localTimeToIso(
                          String(form.get('endsAt') ?? ''),
                          timeZone,
                        ),
                        expectedVersion: schedule.version,
                      })
                    }
                  >
                    <TextInput
                      id={`${id}-return-${schedule.id}`}
                      name="endsAt"
                      type="datetime-local"
                      label={t('Actual return time')}
                      required
                    />
                  </ModuleActionForm>
                  <ModuleActionForm
                    action={cancelAction}
                    submitLabel={t('Cancel Future Away')}
                    input={() =>
                      awayCancelInputSchema.parse({
                        scheduleId: schedule.id,
                        expectedVersion: schedule.version,
                      })
                    }
                  >
                    <p>
                      {t(
                        'Active and future visits from this schedule will stop.',
                      )}
                    </p>
                  </ModuleActionForm>
                </>
              ) : null}
            </section>
          ))
        ) : (
          <p>{t('No Away schedules for this flat.')}</p>
        )}
      </Card>
    </section>
  );
}
