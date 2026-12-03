// BoardUI-derived React Aria tabs and segmented choices for related views.
'use client';

import {
  Tab as AriaTab,
  TabList,
  TabPanel,
  Tabs as AriaTabs,
} from 'react-aria-components';
import { useId, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { useUiTranslator } from './language';

export type TabItem = {
  id: string;
  label: string;
  panel: ReactNode;
};

type TabsProps = {
  items: readonly TabItem[];
  label: string;
  onChange: (id: string) => void;
  value: string;
};

export function Tabs({ items, label, onChange, value }: TabsProps) {
  const id = useId();
  const selectedIndex = items.findIndex((item) => item.id === value);

  if (items.length === 0) {
    return null;
  }
  if (selectedIndex < 0) {
    throw new RangeError('The selected tab must match an item ID.');
  }

  const selected = items[selectedIndex];

  return (
    <AriaTabs
      className="w-full min-w-0"
      onSelectionChange={(key) => {
        const selectedItem = items.find(
          (item) => `${id}-tab-${item.id}` === String(key),
        );
        if (selectedItem) {
          onChange(selectedItem.id);
        }
      }}
      selectedKey={`${id}-tab-${value}`}
    >
      <div className="relative min-w-0 after:pointer-events-none after:absolute after:right-0 after:top-0 after:h-full after:w-space-5 after:bg-gradient-to-l after:from-paper after:to-transparent medium:after:hidden">
        <TabList
          aria-label={label}
          aria-orientation="horizontal"
          className="flex min-w-0 overflow-x-auto border-b border-rule"
        >
          {items.map((item) => {
            return (
              <AriaTab
                aria-controls={`${id}-panel-${item.id}`}
                className="min-h-12 shrink-0 cursor-pointer whitespace-nowrap border-b-2 border-transparent px-space-4 text-body text-ink-muted outline-none hover:text-ink data-[selected]:border-brand data-[selected]:font-semibold data-[selected]:text-brand focus-visible:outline-2 focus-visible:outline-focus"
                id={`${id}-tab-${item.id}`}
                key={item.id}
              >
                {item.label}
              </AriaTab>
            );
          })}
        </TabList>
      </div>
      <TabPanel
        aria-labelledby={`${id}-tab-${selected.id}`}
        className="pt-space-4"
        id={`${id}-tab-${selected.id}`}
      >
        {selected.panel}
      </TabPanel>
    </AriaTabs>
  );
}

export type SegmentOption = {
  id: string;
  label: string;
};

type SegmentedControlProps = {
  label: string;
  onChange: (id: string) => void;
  options: readonly SegmentOption[];
  value: string;
};

export function SegmentedControl({
  label,
  onChange,
  options,
  value,
}: SegmentedControlProps) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = options.findIndex((option) => option.id === value);

  if (options.length > 5) {
    throw new RangeError(
      'Use a select input when a segmented control has more than five options.',
    );
  }
  if (options.length > 0 && selectedIndex < 0) {
    throw new RangeError('The selected segment must match an option ID.');
  }

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % options.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + options.length) % options.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = options.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      buttonRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <div
      aria-label={label}
      className="inline-flex max-w-full overflow-x-auto rounded-md border border-rule-strong bg-surface p-space-1"
      role="group"
    >
      {options.map((option, index) => {
        const selected = index === selectedIndex;
        return (
          <button
            aria-pressed={selected}
            className={`min-h-12 shrink-0 whitespace-nowrap rounded-sm border px-space-3 text-body ${selected ? 'border-brand bg-brand-tint font-semibold text-brand' : 'border-transparent text-ink hover:bg-surface-sunken'}`}
            key={option.id}
            onClick={() => onChange(option.id)}
            onKeyDown={(event) => moveFocus(event, index)}
            ref={(element) => {
              buttonRefs.current[index] = element;
            }}
            tabIndex={selected ? 0 : -1}
            type="button"
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

type DateRangePreset = 'today' | '7days' | 'month' | 'custom';

type DateRangePresetsProps = {
  onChange: (preset: DateRangePreset) => void;
  value: DateRangePreset;
};

const dateRangeOptions: readonly (SegmentOption & { id: DateRangePreset })[] = [
  { id: 'today', label: 'Today' },
  { id: '7days', label: '7 days' },
  { id: 'month', label: 'This month' },
  { id: 'custom', label: 'Custom' },
];

export function DateRangePresets({ onChange, value }: DateRangePresetsProps) {
  const { translate } = useUiTranslator();
  return (
    <SegmentedControl
      label={translate('Date range')}
      onChange={(id) => {
        if (
          id === 'today' ||
          id === '7days' ||
          id === 'month' ||
          id === 'custom'
        ) {
          onChange(id);
        }
      }}
      options={dateRangeOptions.map((option) => ({
        ...option,
        label: translate(option.label),
      }))}
      value={value}
    />
  );
}
