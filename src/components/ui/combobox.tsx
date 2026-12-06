// BoardUI-styled searchable picker with Homeish's existing option-array API.
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent, ReactNode } from 'react';
import { RiArrowDownSLine, RiCheckLine } from '@remixicon/react';
import type { SelectOption } from './select-input';
import { useUiTranslator } from './language';

type ComboboxProps = {
  disabled?: boolean;
  emptyMessage?: ReactNode;
  error?: string;
  helpText?: string;
  id: string;
  label: string;
  onChange: (value: string | null) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  required?: boolean;
  value: string | null;
};

export function Combobox({
  disabled = false,
  emptyMessage,
  error,
  helpText,
  id,
  label,
  onChange,
  options,
  placeholder,
  required = false,
  value,
}: ComboboxProps) {
  const { translate } = useUiTranslator();
  const reactId = useId();
  const listboxId = `${id}-listbox`;
  const containerRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const filteredOptions = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );
  const activeOption = filteredOptions[activeIndex];
  const helpId = helpText ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(' ') || undefined;
  const resolvedEmptyMessage =
    emptyMessage === undefined
      ? translate('No matching options')
      : emptyMessage;

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function closeOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !containerRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }

    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [isOpen]);

  function openOptions() {
    setQuery(selected?.label ?? '');
    setActiveIndex(0);
    setIsOpen(true);
  }

  function chooseOption(option: SelectOption) {
    onChange(option.value);
    setQuery(option.label);
    setIsOpen(false);
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    setQuery(event.currentTarget.value);
    setActiveIndex(0);
    setIsOpen(true);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) {
        openOptions();
      } else {
        setActiveIndex((index) =>
          Math.min(index + 1, filteredOptions.length - 1),
        );
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (isOpen) {
        setActiveIndex((index) => Math.max(index - 1, 0));
      }
    } else if (event.key === 'Enter' && isOpen && activeOption) {
      event.preventDefault();
      chooseOption(activeOption);
    } else if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      setIsOpen(false);
      setQuery(selected?.label ?? '');
    } else if (event.key === 'Tab') {
      setIsOpen(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-space-1">
      <label className="text-body-strong text-ink" htmlFor={id}>
        {label}
        {required ? ` ${translate('(required)')}` : ''}
      </label>
      <div className="relative min-w-0" ref={containerRef}>
        <div
          className={`flex min-h-12 w-full items-center rounded-md border bg-surface ${error ? 'border-danger' : 'border-rule-strong focus-within:border-brand'} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus ${disabled ? 'bg-surface-sunken text-ink-disabled' : ''}`}
        >
          <input
            aria-activedescendant={
              isOpen && activeOption
                ? `${reactId}-option-${activeIndex}`
                : undefined
            }
            aria-autocomplete="list"
            aria-controls={isOpen ? listboxId : undefined}
            aria-describedby={describedBy}
            aria-expanded={isOpen}
            aria-haspopup="listbox"
            aria-invalid={error ? true : undefined}
            autoComplete="off"
            className="min-h-12 min-w-0 flex-1 bg-transparent px-space-4 text-body text-ink outline-none disabled:cursor-not-allowed"
            disabled={disabled}
            id={id}
            onChange={handleChange}
            onFocus={openOptions}
            onKeyDown={handleKeyDown}
            placeholder={placeholder ?? translate('Search options')}
            role="combobox"
            value={isOpen ? query : (selected?.label ?? '')}
          />
          <button
            aria-label={`${translate('Search options')}: ${label}`}
            className="flex min-h-12 min-w-12 items-center justify-center rounded-md text-ink-muted outline-none focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed"
            disabled={disabled}
            onClick={() => (isOpen ? setIsOpen(false) : openOptions())}
            type="button"
          >
            <RiArrowDownSLine aria-hidden="true" className="size-5" />
          </button>
        </div>
        {isOpen ? (
          <div className="absolute inset-x-0 top-full z-50 mt-space-1 max-h-96 overflow-auto rounded-md border border-rule bg-surface p-space-2 shadow-overlay">
            {filteredOptions.length > 0 ? (
              <div
                aria-label={translate('{label} options', { label })}
                id={listboxId}
                role="listbox"
              >
                {filteredOptions.map((option, index) => (
                  <div
                    aria-label={option.label}
                    aria-selected={value === option.value}
                    className={`flex min-h-12 cursor-pointer items-center justify-between rounded-md px-space-4 text-body ${activeIndex === index ? 'bg-brand-tint text-ink' : 'text-ink hover:bg-surface-sunken'}`}
                    id={`${reactId}-option-${index}`}
                    key={option.value}
                    onClick={() => chooseOption(option)}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    role="option"
                  >
                    {option.label}
                    {value === option.value ? (
                      <RiCheckLine
                        aria-hidden="true"
                        className="size-5 text-brand"
                      />
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <div
                className="px-space-4 py-space-3 text-body text-ink-muted"
                role="status"
              >
                {resolvedEmptyMessage}
              </div>
            )}
          </div>
        ) : null}
      </div>
      <p aria-live="polite" className="sr-only">
        {isOpen
          ? translate(
              filteredOptions.length === 1
                ? '{count} result available'
                : '{count} results available',
              { count: filteredOptions.length },
            )
          : ''}
      </p>
      {helpText ? (
        <p className="text-caption text-ink-muted" id={helpId}>
          {helpText}
        </p>
      ) : null}
      {error ? (
        <p className="text-caption text-danger" id={errorId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
