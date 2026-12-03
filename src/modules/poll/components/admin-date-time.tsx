// Capture poll scheduling dates and times as timezone-aware ISO values.
'use client';
import { useState } from 'react';
import { useUiTranslator } from '@/components/ui/language';
import {
  DatePicker,
  TimePicker,
  type TimeParts,
} from '@/components/ui/date-time-inputs';

function timeParts(value: string | null): { date: string; time: TimeParts } {
  if (!value) {
    return {
      date: '',
      time: { hour: '12', minute: '00', period: 'AM' },
    };
  }
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).formatToParts(new Date(value));
  const dateValues = Object.fromEntries(
    dateParts.map(({ type, value: part }) => [type, part]),
  );
  const clockParts = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).formatToParts(new Date(value));
  const clockValues = Object.fromEntries(
    clockParts.map(({ type, value: part }) => [type, part]),
  );
  const period = clockValues.dayPeriod?.toUpperCase();
  return {
    date: `${dateValues.year}-${dateValues.month}-${dateValues.day}`,
    time: {
      hour: clockValues.hour ?? '12',
      minute: clockValues.minute ?? '00',
      period: period === 'PM' ? 'PM' : 'AM',
    },
  };
}

function combineIstDateTime(date: string, time: TimeParts) {
  if (!date) return null;
  const hour12 = Number(time.hour);
  const hour24 = (hour12 % 12) + (time.period === 'PM' ? 12 : 0);
  const hour = String(hour24).padStart(2, '0');
  return new Date(`${date}T${hour}:${time.minute}:00+05:30`).toISOString();
}

export function PollDateTimePicker({
  id,
  label,
  value,
  fieldName,
  required = false,
}: {
  id: string;
  label: string;
  value: string | null;
  fieldName: string;
  required?: boolean;
}) {
  const { translate: t } = useUiTranslator();
  const initial = timeParts(value);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const combined = combineIstDateTime(date, time);
  return (
    <div className="grid gap-space-2">
      <DatePicker
        id={`${id}-date`}
        label={t('{label} date', { label })}
        value={date}
        onChange={setDate}
        required={required}
      />
      <TimePicker
        id={`${id}-time`}
        label={t('{label} time', { label })}
        value={time}
        onChange={setTime}
        required={required}
        timeZone="Asia/Kolkata (IST)"
      />
      <input type="hidden" name={fieldName} value={combined ?? ''} />
    </div>
  );
}
