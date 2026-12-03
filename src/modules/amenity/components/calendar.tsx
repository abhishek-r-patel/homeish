// Show a privacy-filtered month calendar of confirmed society amenity bookings.
'use client';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { createComponentTranslator } from '@/core/i18n/catalogs/hi-components';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import type { AmenityCalendar } from '@/modules/amenity/schemas/validation';
import { formatBillingTimestamp } from '@/modules/billing/server/format';

function moveMonth(month: string, amount: number) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year!, monthNumber! - 1 + amount, 1))
    .toISOString()
    .slice(0, 7);
}

export function AmenityCalendarView({
  calendar,
  baseHref,
}: {
  calendar: AmenityCalendar;
  baseHref: string;
}) {
  const { locale, translate } = useUiTranslator();
  const activeLocale = locale ?? 'en';
  const t = createComponentTranslator(activeLocale, translate);
  const formatTime = (value: string) =>
    activeLocale === 'hi'
      ? formatLocalizedDateTime(new Date(value), activeLocale, {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: calendar.timezone,
        })
      : formatBillingTimestamp(value, calendar.timezone);
  const [year, month] = calendar.month.split('-').map(Number);
  const firstDay = new Date(Date.UTC(year!, month! - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year!, month!, 0)).getUTCDate();
  const bookedByDay = new Map<string, number>();
  for (const entry of calendar.items) {
    const dayParts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        day: '2-digit',
        month: '2-digit',
        timeZone: calendar.timezone,
        year: 'numeric',
      })
        .formatToParts(new Date(entry.starts_at))
        .map(({ type, value }) => [type, value]),
    );
    const day = `${dayParts.year}-${dayParts.month}-${dayParts.day}`;
    const count = bookedByDay.get(day) ?? 0;
    bookedByDay.set(day, count + 1);
  }
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(activeLocale === 'hi' ? 'hi-IN' : 'en-IN', {
      weekday: 'short',
    }).format(new Date(Date.UTC(2026, 0, 4 + index))),
  );
  return (
    <Card
      title={t('Month calendar')}
      description={t(
        'Confirmed bookings only. The booking picker on the date above keeps other units anonymous.',
      )}
    >
      <div className="grid gap-space-3">
        <nav
          aria-label={t('Calendar month navigation')}
          className="flex flex-wrap gap-space-3"
        >
          <a
            className="min-h-12 content-center text-brand underline"
            href={`${baseHref}?month=${moveMonth(calendar.month, -1)}`}
          >
            {t('Previous month')}
          </a>
          <a
            className="min-h-12 content-center text-brand underline"
            href={`${baseHref}?month=${moveMonth(calendar.month, 1)}`}
          >
            {t('Next month')}
          </a>
        </nav>
        <form
          method="get"
          className="flex min-w-0 flex-wrap items-end gap-space-3"
        >
          <label className="grid min-w-0 gap-space-1">
            {t('Calendar month')}
            <input
              className="min-h-12 rounded-md border border-rule px-space-3"
              name="month"
              type="month"
              defaultValue={calendar.month}
              required
            />
          </label>
          <button
            className="min-h-12 rounded-md border border-rule px-space-3"
            type="submit"
          >
            {t('Show month')}
          </button>
        </form>
        <div
          aria-label={t('Month calendar')}
          className="grid grid-cols-7 gap-space-1"
        >
          {weekdays.map((weekday) => (
            <span
              className="py-space-1 text-center text-caption text-ink-muted"
              key={weekday}
            >
              {weekday}
            </span>
          ))}
          {Array.from({ length: firstDay }, (_, index) => (
            <span aria-hidden="true" key={`blank-${index}`} />
          ))}
          {Array.from({ length: daysInMonth }, (_, index) => {
            const day = index + 1;
            const value = `${calendar.month}-${String(day).padStart(2, '0')}`;
            const bookingCount = bookedByDay.get(value) ?? 0;
            const label = new Intl.DateTimeFormat(
              activeLocale === 'hi' ? 'hi-IN' : 'en-IN',
              { dateStyle: 'full', timeZone: calendar.timezone },
            ).format(new Date(`${value}T12:00:00Z`));
            return (
              <a
                aria-label={label}
                className={`relative grid min-h-12 place-items-center rounded-md border text-body outline-none focus-visible:outline-2 focus-visible:outline-focus ${bookingCount > 0 ? 'border-brand bg-brand-tint text-brand' : 'border-transparent bg-surface-sunken text-ink'}`}
                href={`${baseHref}?date=${value}&month=${calendar.month}`}
                key={value}
              >
                {day}
                {bookingCount > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1 size-1.5 rounded-full bg-brand"
                  />
                ) : null}
              </a>
            );
          })}
        </div>
        {calendar.items.length ? (
          <ul className="grid gap-space-3">
            {calendar.items.map((entry) => (
              <li
                key={`${entry.amenity_id}:${entry.starts_at}`}
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
              >
                <p className="text-body-strong">{entry.amenity_name}</p>
                <p>
                  {formatTime(entry.starts_at)} {t('to')}{' '}
                  {formatTime(entry.ends_at)}
                </p>
                {entry.booker_name ? (
                  <p>
                    {entry.booker_name}
                    {entry.unit_number
                      ? ` · ${t('Unit {unit}', { unit: entry.unit_number })}`
                      : ''}
                  </p>
                ) : (
                  <p className="text-caption text-ink-muted">
                    {t('Occupied; identity is not available in this calendar.')}
                  </p>
                )}
                {entry.overlap_warning ? (
                  <p className="text-caption text-danger" role="status">
                    {t(
                      'Data-integrity warning: this booking overlaps another confirmed booking. Existing booking rules were not changed.',
                    )}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No confirmed bookings in this month.')}
          </p>
        )}
        <p className="text-caption text-ink-muted">
          {t('Times use {timezone}.', { timezone: calendar.timezone })}
        </p>
      </div>
    </Card>
  );
}
