// Shared date and time adapters for BoardUI-style form controls.
'use client';

import { Time } from '@internationalized/date';
import {
  DateInput,
  DateSegment,
  I18nProvider,
  Label,
  TimeField,
} from 'react-aria-components';
import { CalendarDatePicker } from './calendar-date-picker';
import { CalendarDateRangePicker } from './calendar-date-range-picker';
import { useUiTranslator } from './language';

type DatePickerProps = {
  error?: string;
  helpText?: string;
  id: string;
  label: string;
  max?: string;
  min?: string;
  onChange: (value: string) => void;
  required?: boolean;
  value: string;
};

export function DatePicker(props: DatePickerProps) {
  return <CalendarDatePicker {...props} />;
}

export { CalendarDateRangePicker as DateRangePicker };

export type TimeParts = {
  hour: string;
  minute: string;
  period: 'AM' | 'PM';
};

type TimePickerProps = {
  error?: string;
  helpText?: string;
  id: string;
  label: string;
  onChange: (value: TimeParts) => void;
  required?: boolean;
  timeZone?: string;
  value: TimeParts;
};

export function TimePicker({
  error,
  helpText,
  id,
  label,
  onChange,
  required = false,
  timeZone,
  value,
}: TimePickerProps) {
  const { locale, translate } = useUiTranslator();
  const describedBy =
    [helpText ? `${id}-help` : undefined, error ? `${id}-error` : undefined]
      .filter(Boolean)
      .join(' ') || undefined;
  const hour = Number(value.hour);
  const minute = Number(value.minute);
  const hour24 = value.period === 'PM' ? (hour % 12) + 12 : Number(hour) % 12;
  const time = new Time(hour24, Number.isFinite(minute) ? minute : 0);

  return (
    <I18nProvider locale={locale === 'hi' ? 'hi-IN' : 'en-IN'}>
      <TimeField
        aria-describedby={describedBy}
        className="grid gap-space-2"
        hourCycle={12}
        isInvalid={Boolean(error)}
        isRequired={required}
        onChange={(next) => {
          if (!next) {
            return;
          }
          const nextHour = next.hour % 12 || 12;
          onChange({
            hour: String(nextHour),
            minute: String(next.minute).padStart(2, '0'),
            period: next.hour >= 12 ? 'PM' : 'AM',
          });
        }}
        value={time}
      >
        <Label className="text-body-strong text-ink" id={`${id}-label`}>
          {label}
          {required ? ` ${translate('(required)')}` : ''}
        </Label>
        <DateInput
          aria-invalid={error ? true : undefined}
          className={`flex min-h-12 items-center rounded-md border bg-surface px-space-4 text-body text-ink outline-none focus-within:border-brand focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus ${error ? 'border-danger' : 'border-rule-strong'}`}
        >
          {(segment) => (
            <DateSegment
              className="min-w-8 rounded-sm px-space-1 py-space-1 text-center outline-none data-[focused]:bg-brand-tint data-[placeholder]:text-ink-muted"
              segment={segment}
            />
          )}
        </DateInput>
        <span className="sr-only">{translate('AM/PM')}</span>
        {timeZone ? (
          <p className="text-caption text-ink-muted">
            {translate('Time zone: {timeZone}', { timeZone })}
          </p>
        ) : null}
        {helpText ? (
          <p className="text-caption text-ink-muted" id={`${id}-help`}>
            {helpText}
          </p>
        ) : null}
        {error ? (
          <p
            className="text-caption text-danger"
            id={`${id}-error`}
            role="alert"
          >
            {error}
          </p>
        ) : null}
      </TimeField>
    </I18nProvider>
  );
}
