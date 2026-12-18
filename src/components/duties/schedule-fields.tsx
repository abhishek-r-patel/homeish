// Render the P69 local schedule controls used by preview and save.
'use client';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import type { DutySchedule } from '@/core/duties/schemas';

const DAYS = [
  [1, 'Monday'],
  [2, 'Tuesday'],
  [3, 'Wednesday'],
  [4, 'Thursday'],
  [5, 'Friday'],
  [6, 'Saturday'],
  [7, 'Sunday'],
] as const;

export function DutyScheduleFields({
  schedule,
  onChange,
}: {
  schedule: DutySchedule;
  onChange: (schedule: DutySchedule) => void;
}) {
  const { translate: t } = useUiTranslator();
  const update = (patch: Partial<DutySchedule>) =>
    onChange({ ...schedule, ...patch } as DutySchedule);
  return (
    <div className="grid gap-space-4">
      <SelectInput
        id="duty-schedule-kind"
        label={t('Schedule')}
        value={schedule.kind}
        onChange={(event) => {
          const base = {
            startDate: schedule.startDate,
            endDate: schedule.endDate,
            holiday: schedule.holiday,
          };
          const kind = event.target.value as DutySchedule['kind'];
          onChange(
            kind === 'one_off'
              ? { kind, ...base }
              : kind === 'interval'
                ? { kind, ...base, intervalDays: 1 }
                : kind === 'weekdays'
                  ? {
                      kind,
                      ...base,
                      weekdays: [1, 2, 3, 4, 5, 6],
                      dueTime: '17:00',
                    }
                  : kind === 'shifts'
                    ? {
                        kind,
                        ...base,
                        weekdays: [1, 2, 3, 4, 5, 6],
                        shifts: [
                          {
                            key: 'morning',
                            label: t('Morning shift'),
                            startTime: '09:00',
                            dueTime: '17:00',
                          },
                        ],
                      }
                    : {
                        kind,
                        ...base,
                        everyMonths: 1,
                        dayRule: {
                          type: 'calendar_day',
                          day: 1,
                          invalid: 'last_day',
                        },
                        dueTime: '17:00',
                      },
          );
        }}
        options={[
          { value: 'one_off', label: t('One time') },
          { value: 'interval', label: t('Every N days') },
          { value: 'weekdays', label: t('Selected weekdays') },
          { value: 'shifts', label: t('Named shifts') },
          { value: 'monthly', label: t('Monthly') },
        ]}
      />
      <div className="grid gap-space-3 large:grid-cols-2">
        <TextInput
          id="duty-start-date"
          label={t('Start Date')}
          type="date"
          required
          value={schedule.startDate}
          onChange={(event) =>
            update({ startDate: event.target.value } as Partial<DutySchedule>)
          }
        />
        <TextInput
          id="duty-end-date"
          label={t('End Date')}
          type="date"
          min={schedule.startDate}
          value={schedule.endDate ?? ''}
          onChange={(event) =>
            update({
              endDate: event.target.value || null,
            } as Partial<DutySchedule>)
          }
        />
      </div>
      {schedule.kind === 'interval' ? (
        <TextInput
          id="duty-interval-days"
          label={t('Repeat every days')}
          type="number"
          min={1}
          max={365}
          value={schedule.intervalDays}
          onChange={(event) =>
            onChange({
              ...schedule,
              intervalDays: Number(event.target.value),
            })
          }
        />
      ) : null}
      {schedule.kind === 'weekdays' || schedule.kind === 'shifts' ? (
        <fieldset className="grid gap-space-2">
          <legend className="text-body font-medium">{t('Workdays')}</legend>
          <div className="flex flex-wrap gap-space-3">
            {DAYS.map(([value, label]) => (
              <label
                className="inline-flex min-h-12 items-center gap-space-2"
                key={value}
              >
                <input
                  checked={schedule.weekdays.includes(value)}
                  type="checkbox"
                  onChange={(event) => {
                    const weekdays = event.target.checked
                      ? [...schedule.weekdays, value].toSorted()
                      : schedule.weekdays.filter((day) => day !== value);
                    onChange({ ...schedule, weekdays });
                  }}
                />
                {t(label)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {schedule.kind === 'weekdays' || schedule.kind === 'monthly' ? (
        <TextInput
          id="duty-due-time"
          label={t('Due Time')}
          type="time"
          value={schedule.dueTime}
          onChange={(event) =>
            onChange({ ...schedule, dueTime: event.target.value })
          }
        />
      ) : null}
      {schedule.kind === 'monthly' ? (
        <div className="grid gap-space-3 large:grid-cols-3">
          <SelectInput
            id="duty-month-interval"
            label={t('Repeat')}
            value={String(schedule.everyMonths)}
            onChange={(event) =>
              onChange({
                ...schedule,
                everyMonths: Number(event.target.value) as 1 | 3 | 6 | 12,
              })
            }
            options={[
              { value: '1', label: t('Every month') },
              { value: '3', label: t('Every 3 months') },
              { value: '6', label: t('Every 6 months') },
              { value: '12', label: t('Every 12 months') },
            ]}
          />
          <SelectInput
            id="duty-day-rule"
            label={t('Day Rule')}
            value={schedule.dayRule.type}
            onChange={(event) =>
              onChange({
                ...schedule,
                dayRule:
                  event.target.value === 'calendar_day'
                    ? { type: 'calendar_day', day: 1, invalid: 'last_day' }
                    : { type: 'working_day', ordinal: 1, invalid: 'skip' },
              })
            }
            options={[
              { value: 'calendar_day', label: t('Calendar day') },
              { value: 'working_day', label: t('Working day') },
            ]}
          />
          {schedule.dayRule.type === 'calendar_day' ? (
            <TextInput
              id="duty-calendar-day"
              label={t('Day')}
              type="number"
              min={1}
              max={31}
              value={schedule.dayRule.day}
              onChange={(event) => {
                const currentRule = schedule.dayRule;
                if (currentRule.type !== 'calendar_day') return;
                onChange({
                  ...schedule,
                  dayRule: {
                    ...currentRule,
                    day: Number(event.target.value),
                  },
                });
              }}
            />
          ) : null}
        </div>
      ) : null}
      {schedule.kind === 'shifts'
        ? schedule.shifts.map((shift, index) => (
            <fieldset className="grid gap-space-3" key={shift.key}>
              <legend className="text-body font-medium">
                {t('Shift {number}', { number: index + 1 })}
              </legend>
              <TextInput
                id={`duty-shift-label-${index}`}
                label={t('Shift Name')}
                value={shift.label}
                onChange={(event) => {
                  const shifts = schedule.shifts.map((value, at) =>
                    at === index
                      ? { ...value, label: event.target.value }
                      : value,
                  );
                  onChange({ ...schedule, shifts });
                }}
              />
              <div className="grid gap-space-3 large:grid-cols-2">
                <TextInput
                  id={`duty-shift-start-${index}`}
                  label={t('Start Time')}
                  type="time"
                  value={shift.startTime}
                  onChange={(event) => {
                    const shifts = schedule.shifts.map((value, at) =>
                      at === index
                        ? { ...value, startTime: event.target.value }
                        : value,
                    );
                    onChange({ ...schedule, shifts });
                  }}
                />
                <TextInput
                  id={`duty-shift-due-${index}`}
                  label={t('Due Time')}
                  type="time"
                  value={shift.dueTime}
                  onChange={(event) => {
                    const shifts = schedule.shifts.map((value, at) =>
                      at === index
                        ? { ...value, dueTime: event.target.value }
                        : value,
                    );
                    onChange({ ...schedule, shifts });
                  }}
                />
              </div>
            </fieldset>
          ))
        : null}
      {schedule.kind === 'shifts' && schedule.shifts.length < 8 ? (
        <button
          className="min-h-12 text-left text-body text-brand underline"
          type="button"
          onClick={() =>
            onChange({
              ...schedule,
              shifts: [
                ...schedule.shifts,
                {
                  key: `shift-${schedule.shifts.length + 1}`,
                  label: `${t('Shift')} ${schedule.shifts.length + 1}`,
                  startTime: '17:00',
                  dueTime: '06:00',
                },
              ],
            })
          }
        >
          {t('Add another shift')}
        </button>
      ) : null}
      <SelectInput
        id="duty-holiday-policy"
        label={t('Non-working date')}
        value={schedule.holiday}
        onChange={(event) =>
          update({
            holiday: event.target.value as DutySchedule['holiday'],
          } as Partial<DutySchedule>)
        }
        options={[
          { value: 'keep', label: t('Keep the date') },
          { value: 'skip', label: t('Skip') },
          { value: 'earlier', label: t('Move to earlier working day') },
          { value: 'later', label: t('Move to later working day') },
        ]}
      />
    </div>
  );
}
