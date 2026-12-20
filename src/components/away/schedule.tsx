// Preview exact finite Away occurrences before one authoritative save.
'use client';
import { useId } from 'react';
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
  awayReturnInputSchema,
  awayScheduleInputSchema,
  type AwaySchedule,
} from '@/core/away/schemas';
import { previewAwaySchedule } from '@/core/away/schedule';
import { localTimeToIso } from '@/lib/local-time';

export function AwayScheduleControls({
  unitId,
  timeZone,
  schedules,
  saveAction,
  cancelAction,
  returnAction,
}: {
  unitId: string;
  timeZone: string;
  schedules: readonly AwaySchedule[];
  saveAction: ModuleFormAction;
  cancelAction: ModuleFormAction;
  returnAction: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Plan Away')}
        description={t(
          'Review exact society-local dates, overlap and the 90-day continuous limit before saving.',
        )}
      >
        <ModuleActionForm
          action={saveAction}
          idempotent
          submitLabel={t('Confirm Away Schedule')}
          input={(form, clientRequestId) => {
            const repeatKind = form.get('repeatKind') as
              'once' | 'weekly' | 'alternate_week' | 'monthly' | 'custom';
            const preview = previewAwaySchedule({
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
            });
            return awayScheduleInputSchema.parse({
              unitId,
              repeatKind,
              periods: preview.periods,
              clientRequestId,
            });
          }}
        >
          <div className="grid gap-space-3 medium:grid-cols-2">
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
