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
  monthlyMode?: 'day' | 'ordinal';
  monthlyOrdinal?: 1 | 2 | 3 | 4 | 5;
  monthlyWeekday?: number;
  existingPeriods?: readonly { startsAt: string; endsAt: string }[];
  allowExtension?: boolean;
};

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDateDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDate(date);
}

function monthlyDates(startDate: string, endDate: string, monthDay: number) {
  const dates: string[] = [];
  let cursor = new Date(`${startDate}T00:00:00Z`);
  const day = monthDay;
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

function monthlyOrdinalDates(
  startDate: string,
  endDate: string,
  ordinal: number,
  weekday: number,
) {
  const dates: string[] = [];
  const end = new Date(`${endDate}T00:00:00Z`);
  let cursor = new Date(`${startDate}T00:00:00Z`);
  cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), 1));
  while (cursor <= end) {
    const month = cursor.getUTCMonth();
    const year = cursor.getUTCFullYear();
    const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const offset = (weekday - firstWeekday + 7) % 7;
    const candidateDate =
      ordinal === 5
        ? 1 +
          offset +
          Math.floor(
            (new Date(Date.UTC(year, month + 1, 0)).getUTCDate() - 1 - offset) /
              7,
          ) *
            7
        : 1 + offset + (ordinal - 1) * 7;
    const candidate = new Date(Date.UTC(year, month, candidateDate));
    if (
      candidate.getUTCMonth() === month &&
      isoDate(candidate) >= startDate &&
      isoDate(candidate) <= endDate
    ) {
      dates.push(isoDate(candidate));
    }
    cursor = new Date(Date.UTC(year, month + 1, 1));
  }
  return dates;
}

export function awayContinuousDays(
  periods: readonly { startsAt: string; endsAt: string }[],
) {
  const sorted = [...periods].sort(
    (left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt),
  );
  let groupStart = 0;
  let groupEnd = 0;
  let longest = 0;
  for (const period of sorted) {
    const start = Date.parse(period.startsAt);
    const end = Date.parse(period.endsAt);
    if (!groupStart || start > groupEnd) {
      groupStart = start;
      groupEnd = end;
    } else {
      groupEnd = Math.max(groupEnd, end);
    }
    longest = Math.max(longest, groupEnd - groupStart);
  }
  return longest / 86400000;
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
    if (input.monthlyMode === 'ordinal') {
      dates = monthlyOrdinalDates(
        input.startDate,
        input.endDate,
        input.monthlyOrdinal ?? 1,
        input.monthlyWeekday ??
          new Date(`${input.startDate}T00:00:00Z`).getUTCDay(),
      );
    } else {
      const monthly = monthlyDates(
        input.startDate,
        input.endDate,
        new Date(`${input.startDate}T00:00:00Z`).getUTCDate(),
      );
      dates = monthly.dates;
      skipped.push(...monthly.skipped);
    }
  } else if (input.repeatKind === 'once') {
    const lastDate =
      input.endDate === input.startDate && input.endsTime <= input.startsTime
        ? addDateDays(input.endDate, 1)
        : input.endDate;
    const periods = [
      {
        startsAt: localTimeToIso(
          `${input.startDate}T${input.startsTime}`,
          input.timeZone,
        ),
        endsAt: localTimeToIso(`${lastDate}T${input.endsTime}`, input.timeZone),
      },
    ];
    const continuousDays = awayContinuousDays([
      ...(input.existingPeriods ?? []),
      ...periods,
    ]);
    if (continuousDays > 90 && !input.allowExtension) {
      throw new Error('Away coverage exceeds 90 continuous days.');
    }
    return {
      periods,
      skippedDates: [],
      continuousDays,
    };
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
  const continuousDays = awayContinuousDays([
    ...(input.existingPeriods ?? []),
    ...sorted,
  ]);
  if (continuousDays > 90 && !input.allowExtension) {
    throw new Error('Away coverage exceeds 90 continuous days.');
  }
  return { periods: sorted, skippedDates: skipped, continuousDays };
}
