// Preview finite society-local recurrences and enforce the 90-day boundary.
import { localTimeToIso } from '@/lib/local-time';

export type AwayRepeatKind =
  'once' | 'weekly' | 'alternate_week' | 'monthly' | 'custom';

export type AwaySchedulePreviewInput = {
  startDate: string;
  endDate: string;
  startsTime: string;
  endsTime: string;
  timeZone: string;
  repeatKind: AwayRepeatKind;
  weekdays?: readonly number[];
  customDates?: readonly string[];
};

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDateDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDate(date);
}

function monthlyDates(startDate: string, endDate: string) {
  const dates: string[] = [];
  let cursor = new Date(`${startDate}T00:00:00Z`);
  const day = cursor.getUTCDate();
  const end = new Date(`${endDate}T00:00:00Z`);
  const skipped: string[] = [];
  while (cursor <= end) {
    const candidate = new Date(
      Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), day),
    );
    if (
      candidate.getUTCFullYear() === cursor.getUTCFullYear() &&
      candidate.getUTCMonth() === cursor.getUTCMonth()
    ) {
      dates.push(isoDate(candidate));
    } else {
      skipped.push(
        `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      );
    }
    cursor = new Date(
      Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1),
    );
  }
  return { dates, skipped };
}

export function previewAwaySchedule(input: AwaySchedulePreviewInput) {
  if (input.endDate < input.startDate) {
    throw new Error('The Away end date must follow the start date.');
  }
  let dates: string[] = [];
  const skipped: string[] = [];
  if (input.repeatKind === 'custom') {
    dates = [...new Set(input.customDates ?? [])].sort();
  } else if (input.repeatKind === 'monthly') {
    const monthly = monthlyDates(input.startDate, input.endDate);
    dates = monthly.dates;
    skipped.push(...monthly.skipped);
  } else if (input.repeatKind === 'once') {
    dates = [input.startDate];
  } else {
    const step = input.repeatKind === 'alternate_week' ? 14 : 7;
    const weekdays = new Set(
      input.repeatKind === 'weekly'
        ? input.weekdays?.length
          ? input.weekdays
          : [new Date(`${input.startDate}T00:00:00Z`).getUTCDay()]
        : [new Date(`${input.startDate}T00:00:00Z`).getUTCDay()],
    );
    const anchor = new Date(`${input.startDate}T00:00:00Z`);
    for (
      let cursor = new Date(anchor);
      isoDate(cursor) <= input.endDate;
      cursor.setUTCDate(cursor.getUTCDate() + step)
    ) {
      const weekStart = isoDate(cursor);
      for (const weekday of weekdays) {
        const candidate = new Date(`${weekStart}T00:00:00Z`);
        candidate.setUTCDate(
          candidate.getUTCDate() + ((weekday - candidate.getUTCDay() + 7) % 7),
        );
        if (
          isoDate(candidate) >= input.startDate &&
          isoDate(candidate) <= input.endDate
        ) {
          dates.push(isoDate(candidate));
        }
      }
    }
  }
  const periods = dates.map((date) => {
    const startsAt = localTimeToIso(
      `${date}T${input.startsTime}`,
      input.timeZone,
    );
    const endDate =
      input.endsTime <= input.startsTime ? addDateDays(date, 1) : date;
    return {
      startsAt,
      endsAt: localTimeToIso(`${endDate}T${input.endsTime}`, input.timeZone),
    };
  });
  const sorted = periods.sort(
    (left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt),
  );
  let continuousEnd = 0;
  let longestSeconds = 0;
  for (const period of sorted) {
    const start = Date.parse(period.startsAt);
    const end = Date.parse(period.endsAt);
    if (start > continuousEnd) continuousEnd = start;
    continuousEnd = Math.max(continuousEnd, end);
    longestSeconds = Math.max(longestSeconds, (continuousEnd - start) / 1000);
  }
  if (longestSeconds > 90 * 86400) {
    throw new Error('Away coverage exceeds 90 continuous days.');
  }
  return { periods: sorted, skippedDates: skipped };
}
