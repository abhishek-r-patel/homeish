// Render India-time meeting date controls and derive the configured notice period.
'use client';
import { useState } from 'react';
import { useUiTranslator } from '@/components/ui/language';
import {
  DatePicker,
  TimePicker,
  type TimeParts,
} from '@/components/ui/date-time-inputs';
import type {
  MeetingSettings,
  MeetingType,
} from '@/modules/meeting/schemas/validation';
function timeParts(value: string | null): { date: string; time: TimeParts } {
  if (!value) {
    return { date: '', time: { hour: '6', minute: '00', period: 'PM' } };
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
  const hour24 = (Number(time.hour) % 12) + (time.period === 'PM' ? 12 : 0);
  const hour = String(hour24).padStart(2, '0');
  const parsed = new Date(`${date}T${hour}:${time.minute}:00+05:30`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function MeetingDateTimePicker({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { translate: t } = useUiTranslator();
  const initial = timeParts(value);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  return (
    <div className="grid gap-space-2">
      <DatePicker
        id={`${id}-date`}
        label={t('{label} Date', { label })}
        value={date}
        onChange={(next) => {
          setDate(next);
          onChange(combineIstDateTime(next, time));
        }}
      />
      <TimePicker
        id={`${id}-time`}
        label={t('{label} Time', { label })}
        value={time}
        onChange={(next) => {
          setTime(next);
          onChange(combineIstDateTime(date, next));
        }}
        timeZone="Asia/Kolkata (IST)"
      />
    </div>
  );
}

export function requiredNoticeDays(
  settings: MeetingSettings,
  type: MeetingType,
) {
  return type === 'agm'
    ? settings.notice_days_agm
    : type === 'sgm'
      ? settings.notice_days_sgm
      : settings.notice_days_committee;
}
