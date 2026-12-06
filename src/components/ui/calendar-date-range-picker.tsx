// Adapted from BoardUI's MIT date-range picker for Homeish's Holo controls.
'use client';

import { parseDate, today } from '@internationalized/date';
import {
  Button,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  DateInput,
  DateRangePicker,
  DateSegment,
  Dialog,
  Group,
  Heading,
  I18nProvider,
  Label,
  Popover,
  RangeCalendar,
} from 'react-aria-components';
import {
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiCalendarLine,
} from '@remixicon/react';
import { useState } from 'react';
import { useUiTranslator } from './language';

type DateRange = { end: string; start: string };

type CalendarDateRangePickerProps = {
  helpText?: string;
  id: string;
  label: string;
  onChange: (value: DateRange) => void;
  required?: boolean;
  value: DateRange;
};

function toCalendarRange(value: DateRange) {
  try {
    return { start: parseDate(value.start), end: parseDate(value.end) };
  } catch {
    return null;
  }
}

export function CalendarDateRangePicker({
  helpText,
  id,
  label,
  onChange,
  required = false,
  value,
}: CalendarDateRangePickerProps) {
  const { locale, translate } = useUiTranslator();
  const dateLocale = locale === 'hi' ? 'hi-IN' : 'en-IN';
  const committed = toCalendarRange(value);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(committed);

  const todayInSociety = today('Asia/Kolkata');
  const quickPicks = [
    {
      label: translate('Today'),
      range: { start: todayInSociety, end: todayInSociety },
    },
    {
      label: translate('7 Days'),
      range: {
        start: todayInSociety.subtract({ days: 6 }),
        end: todayInSociety,
      },
    },
    {
      label: translate('This Month'),
      range: {
        start: todayInSociety.set({ day: 1 }),
        end: todayInSociety
          .set({ day: 1 })
          .add({ months: 1 })
          .subtract({ days: 1 }),
      },
    },
  ];

  return (
    <I18nProvider locale={dateLocale}>
      <DateRangePicker
        className="grid gap-space-1"
        isOpen={open}
        isRequired={required}
        onChange={(next) => {
          setPending(next);
          if (!open && next) {
            onChange({
              start: next.start.toString(),
              end: next.end.toString(),
            });
          }
        }}
        onOpenChange={(next) => {
          if (next) {
            setPending(toCalendarRange(value));
          }
          setOpen(next);
        }}
        value={open ? pending : committed}
      >
        <Label className="text-body-strong text-ink">
          {label}
          {required ? ` ${translate('(required)')}` : ''}
        </Label>
        <Group className="flex min-h-12 min-w-0 flex-wrap items-center rounded-md border border-rule-strong bg-surface px-space-3 focus-within:border-brand focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus">
          <DateInput
            className="flex min-w-0 items-center text-body"
            slot="start"
          >
            {(segment) => (
              <DateSegment
                className="rounded-sm px-space-1 py-space-1 outline-none data-[focused]:bg-brand-tint"
                segment={segment}
              />
            )}
          </DateInput>
          <span aria-hidden="true" className="px-space-2 text-ink-muted">
            –
          </span>
          <DateInput className="flex min-w-0 items-center text-body" slot="end">
            {(segment) => (
              <DateSegment
                className="rounded-sm px-space-1 py-space-1 outline-none data-[focused]:bg-brand-tint"
                segment={segment}
              />
            )}
          </DateInput>
          <Button
            aria-label={label}
            className="ms-auto flex size-12 items-center justify-center rounded-md text-ink-muted outline-none focus-visible:outline-2 focus-visible:outline-focus"
            id={`${id}-expanded`}
          >
            <RiCalendarLine aria-hidden="true" className="size-5" />
          </Button>
        </Group>
        <Popover
          className="z-50 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-rule bg-surface p-space-3 shadow-overlay"
          offset={8}
        >
          <Dialog
            aria-label={label}
            className="min-w-0 max-w-full outline-none"
          >
            <div className="grid min-w-0 gap-space-3">
              <div className="flex flex-wrap gap-space-2">
                {quickPicks.map((quickPick) => (
                  <Button
                    className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body outline-none hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-focus"
                    key={quickPick.label}
                    onClick={() => setPending(quickPick.range)}
                  >
                    {quickPick.label}
                  </Button>
                ))}
              </div>
              <RangeCalendar
                className="w-full min-w-0"
                onChange={setPending}
                value={pending}
              >
                <header className="flex items-center justify-between gap-space-2 px-space-2 pb-space-2">
                  <Button
                    className="flex size-12 items-center justify-center rounded-md outline-none hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-focus"
                    slot="previous"
                  >
                    <RiArrowLeftSLine aria-hidden="true" className="size-5" />
                  </Button>
                  <Heading className="text-subheading" />
                  <Button
                    className="flex size-12 items-center justify-center rounded-md outline-none hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-focus"
                    slot="next"
                  >
                    <RiArrowRightSLine aria-hidden="true" className="size-5" />
                  </Button>
                </header>
                <div
                  aria-label={translate('Calendar dates')}
                  className="w-full min-w-0 max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  role="region"
                  tabIndex={0}
                >
                  <CalendarGrid className="w-max border-separate border-spacing-0">
                    <CalendarGridHeader>
                      {(day) => (
                        <CalendarHeaderCell className="h-12 text-center text-caption text-ink-muted">
                          {day}
                        </CalendarHeaderCell>
                      )}
                    </CalendarGridHeader>
                    <CalendarGridBody>
                      {(date) => (
                        <CalendarCell
                          className="size-12 cursor-pointer rounded-md text-center text-body outline-none hover:bg-brand-tint data-[disabled]:cursor-not-allowed data-[disabled]:text-ink-disabled data-[selected]:bg-brand data-[selected]:text-on-brand data-[focused]:outline-2 data-[focused]:outline-focus"
                          date={date}
                        />
                      )}
                    </CalendarGridBody>
                  </CalendarGrid>
                </div>
              </RangeCalendar>
              <div className="flex flex-col-reverse gap-space-2 medium:flex-row medium:justify-end">
                <Button
                  className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-4 text-body outline-none focus-visible:outline-2 focus-visible:outline-focus"
                  onClick={() => {
                    setPending(committed);
                    setOpen(false);
                  }}
                >
                  {translate('Cancel')}
                </Button>
                <Button
                  className="min-h-12 rounded-md bg-brand px-space-4 text-body-strong text-on-brand outline-none focus-visible:outline-2 focus-visible:outline-focus"
                  isDisabled={!pending}
                  onClick={() => {
                    if (pending) {
                      onChange({
                        start: pending.start.toString(),
                        end: pending.end.toString(),
                      });
                      setOpen(false);
                    }
                  }}
                >
                  {translate('Apply')}
                </Button>
              </div>
            </div>
          </Dialog>
        </Popover>
        {helpText ? (
          <p className="text-caption text-ink-muted" id={`${id}-help`}>
            {helpText}
          </p>
        ) : null}
      </DateRangePicker>
    </I18nProvider>
  );
}
