// Adapted from BoardUI's MIT date picker for Homeish's Holo controls.
'use client';

import { parseDate } from '@internationalized/date';
import {
  Button,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  DateInput,
  DatePicker as AriaDatePicker,
  DateSegment,
  Dialog,
  Group,
  Heading,
  I18nProvider,
  Label,
  Popover,
} from 'react-aria-components';
import {
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiCalendarLine,
} from '@remixicon/react';
import { useUiTranslator } from './language';

export type CalendarDatePickerProps = {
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

function calendarDate(value: string | undefined) {
  if (!value) {
    return null;
  }
  try {
    return parseDate(value);
  } catch {
    return null;
  }
}

export function CalendarDatePicker({
  error,
  helpText,
  id,
  label,
  max,
  min,
  onChange,
  required = false,
  value,
}: CalendarDatePickerProps) {
  const { locale, translate } = useUiTranslator();
  const dateLocale = locale === 'hi' ? 'hi-IN' : 'en-IN';
  const selected = calendarDate(value);
  const minValue = calendarDate(min);
  const maxValue = calendarDate(max);
  const helpId = helpText ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(' ') || undefined;
  const selectedText = selected
    ? new Intl.DateTimeFormat(dateLocale, {
        dateStyle: 'long',
        ...(dateLocale === 'hi-IN' ? { numberingSystem: 'latn' } : {}),
      }).format(new Date(`${value}T00:00:00`))
    : '';

  return (
    <I18nProvider locale={dateLocale}>
      <AriaDatePicker
        aria-describedby={describedBy}
        className="grid gap-space-1"
        isInvalid={Boolean(error)}
        isRequired={required}
        maxValue={maxValue}
        minValue={minValue}
        onChange={(next) => onChange(next?.toString() ?? '')}
        value={selected}
      >
        <Label className="text-body-strong text-ink" id={`${id}-label`}>
          {label}
          {required ? ` ${translate('(required)')}` : ''}
        </Label>
        <Group
          aria-invalid={error ? true : undefined}
          className={`flex min-h-12 items-center rounded-md border bg-surface px-space-3 focus-within:border-brand focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus ${error ? 'border-danger' : 'border-rule-strong'}`}
        >
          <DateInput className="flex min-w-0 flex-1 items-center text-body text-ink outline-none">
            {(segment) => (
              <DateSegment
                className="rounded-sm px-space-1 py-space-1 outline-none data-[focused]:bg-brand-tint data-[placeholder]:text-ink-muted"
                segment={segment}
              />
            )}
          </DateInput>
          <Button
            aria-label={translate('Choose a date')}
            className="flex size-12 items-center justify-center rounded-md text-ink-muted outline-none focus-visible:outline-2 focus-visible:outline-focus"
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
            aria-label={translate('Choose a date')}
            className="min-w-0 max-w-full outline-none"
          >
            <Calendar className="min-w-0">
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
                        className="size-12 cursor-pointer rounded-md text-center text-body outline-none hover:bg-brand-tint data-[disabled]:cursor-not-allowed data-[disabled]:text-ink-disabled data-[outside-month]:text-ink-disabled data-[selected]:bg-brand data-[selected]:text-on-brand data-[focused]:outline-2 data-[focused]:outline-focus"
                        date={date}
                      />
                    )}
                  </CalendarGridBody>
                </CalendarGrid>
              </div>
            </Calendar>
          </Dialog>
        </Popover>
        {helpText ? (
          <p className="text-caption text-ink-muted" id={helpId}>
            {helpText}
          </p>
        ) : null}
        {error ? (
          <p className="text-caption text-danger" id={errorId} role="alert">
            {error}
          </p>
        ) : null}
        {selectedText ? (
          <p
            aria-live="polite"
            className="text-caption text-ink-muted"
            id={`${id}-value`}
          >
            {translate('Selected date: {date}', { date: selectedText })}
          </p>
        ) : null}
      </AriaDatePicker>
    </I18nProvider>
  );
}
