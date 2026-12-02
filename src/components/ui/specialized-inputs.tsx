// Semantic input variants for common identity, code, amount and search fields.
'use client';

import type {
  ChangeEvent,
  ChangeEventHandler,
  ClipboardEvent,
  KeyboardEvent,
  TextareaHTMLAttributes,
} from 'react';
import { useRef, useState } from 'react';
import { RiCloseLine, RiSearchLine } from '@remixicon/react';
import { TextInput } from './text-input';
import { useUiTranslator } from './language';
import { setNativeValue } from './native-control';

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function digitsOnly(value: string, maximumLength: number): string {
  return value.replace(/\D/g, '').slice(0, maximumLength);
}

type SpecializedInputProps = Omit<
  Parameters<typeof TextInput>[0],
  'type' | 'inputMode' | 'autoComplete' | 'maxLength' | 'pattern'
>;

export function EmailInput({
  onBlur,
  onChange,
  ...props
}: SpecializedInputProps & {
  onBlur?: SpecializedInputProps['onBlur'];
  onChange?: ChangeEventHandler<HTMLInputElement>;
}) {
  return (
    <TextInput
      {...props}
      autoComplete="email"
      inputMode="email"
      onBlur={(event) => {
        const normalized = normalizeEmail(event.currentTarget.value);
        if (normalized !== event.currentTarget.value) {
          event.currentTarget.value = normalized;
          onChange?.(event);
        }
        onBlur?.(event);
      }}
      onChange={(event) => {
        event.currentTarget.value = normalizeEmail(event.currentTarget.value);
        onChange?.(event);
      }}
      type="email"
    />
  );
}

export function CodeInput({
  onChange,
  className = '',
  defaultValue,
  error,
  helpText,
  id,
  label,
  required,
  value,
  disabled,
  name,
  ...props
}: SpecializedInputProps & {
  onChange?: ChangeEventHandler<HTMLInputElement>;
}) {
  const { translate } = useUiTranslator();
  const hiddenRef = useRef<HTMLInputElement>(null);
  const digitRefs = useRef<Array<HTMLInputElement | null>>([]);
  const initialValue =
    typeof defaultValue === 'string' ? defaultValue.replace(/\D/g, '') : '';
  const [uncontrolledCode, setUncontrolledCode] = useState(
    initialValue.slice(0, 6),
  );
  const code =
    typeof value === 'string'
      ? digitsOnly(value, 6)
      : typeof value === 'number'
        ? digitsOnly(String(value), 6)
        : uncontrolledCode;
  const helpId = helpText ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy =
    [props['aria-describedby'], helpId, errorId].filter(Boolean).join(' ') ||
    undefined;

  function commit(next: string) {
    const clean = digitsOnly(next, 6);
    if (value === undefined) {
      setUncontrolledCode(clean);
    }
    const hidden = hiddenRef.current;
    if (hidden) {
      setNativeValue(hidden, clean);
      hidden.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function focusDigit(index: number) {
    const digit = digitRefs.current[Math.max(0, Math.min(index, 5))];
    digit?.focus();
    digit?.select();
  }

  function writeFrom(index: number, digits: string) {
    const clean = digitsOnly(digits, 6);
    if (!clean) {
      return;
    }
    const next = code.padEnd(6, ' ').split('');
    for (
      let offset = 0;
      offset < clean.length && index + offset < 6;
      offset++
    ) {
      next[index + offset] = clean[offset];
    }
    commit(next.join('').trimEnd());
    focusDigit(index + clean.length);
  }

  function onDigitKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    index: number,
  ) {
    if (event.key === 'Backspace') {
      event.preventDefault();
      const next = code.padEnd(6, ' ').split('');
      if (code[index]) {
        next[index] = ' ';
        commit(next.join('').trimEnd());
      } else {
        next[Math.max(0, index - 1)] = ' ';
        commit(next.join('').trimEnd());
        focusDigit(index - 1);
      }
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusDigit(index - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusDigit(index + 1);
    }
  }

  function onDigitPaste(
    event: ClipboardEvent<HTMLInputElement>,
    index: number,
  ) {
    event.preventDefault();
    writeFrom(index, event.clipboardData.getData('text'));
  }

  return (
    <div className="grid gap-space-1">
      <label className="text-body-strong text-ink" htmlFor={`${id}-digit-0`}>
        {label}
        {required ? ` ${translate('(required)')}` : ''}
      </label>
      <div
        aria-label={label}
        className={`flex min-w-0 max-w-full flex-wrap items-center gap-space-1 ${className}`}
        role="group"
      >
        {Array.from({ length: 6 }, (_, index) => (
          <div
            className={`min-w-8 max-w-12 flex-1 ${index === 3 ? 'ms-space-1' : ''}`}
            key={index}
          >
            <input
              aria-describedby={describedBy}
              aria-invalid={error ? true : undefined}
              aria-label={translate('Digit {digit} of 6', {
                digit: index + 1,
              })}
              autoFocus={index === 0 ? props.autoFocus : undefined}
              autoComplete="one-time-code"
              className={`h-12 w-full rounded-md border bg-surface text-center font-mono text-heading tabular-nums text-ink outline-none hover:border-brand focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-disabled ${error ? 'border-danger' : 'border-rule-strong'}`}
              disabled={disabled}
              id={`${id}-digit-${index}`}
              inputMode="numeric"
              maxLength={6}
              onChange={(event) => writeFrom(index, event.currentTarget.value)}
              onFocus={(event) => event.currentTarget.select()}
              onKeyDown={(event) => onDigitKeyDown(event, index)}
              onPaste={(event) => onDigitPaste(event, index)}
              pattern="[0-9]"
              readOnly={props.readOnly}
              ref={(element) => {
                digitRefs.current[index] = element;
              }}
              type="text"
              value={code[index] ?? ''}
            />
          </div>
        ))}
        <input
          autoComplete="one-time-code"
          className="sr-only"
          defaultValue={value === undefined ? initialValue : undefined}
          disabled={disabled}
          id={id}
          aria-label={label}
          maxLength={6}
          name={name}
          onChange={onChange}
          pattern="[0-9]{6}"
          ref={hiddenRef}
          required={required}
          tabIndex={-1}
          type="text"
          value={value}
        />
      </div>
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

export function PhoneInput({
  onChange,
  ...props
}: SpecializedInputProps & {
  onChange?: ChangeEventHandler<HTMLInputElement>;
}) {
  return (
    <TextInput
      {...props}
      autoComplete="tel-national"
      inputMode="numeric"
      maxLength={10}
      onChange={(event) => updateDigits(event, 10, onChange)}
      pattern="[0-9]{10}"
      startAdornment="+91"
      type="tel"
    />
  );
}

export function AmountInput(props: SpecializedInputProps) {
  return (
    <TextInput
      {...props}
      autoComplete="off"
      className={`text-right tabular-nums ${props.className ?? ''}`}
      inputMode="decimal"
      startAdornment="₹"
      type="text"
    />
  );
}

type SearchInputProps = Omit<SpecializedInputProps, 'value' | 'onChange'> & {
  onChange: ChangeEventHandler<HTMLInputElement>;
  onClear: () => void;
  value: string;
};

export function SearchInput({
  onChange,
  onClear,
  value,
  ...props
}: SearchInputProps) {
  const { translate } = useUiTranslator();
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <TextInput
      {...props}
      autoComplete="off"
      endAdornment={
        value ? (
          <button
            aria-label={translate('Clear search')}
            className="flex size-12 shrink-0 items-center justify-center rounded-md text-ink-muted outline-none hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            onClick={() => {
              onClear();
              inputRef.current?.focus();
            }}
            type="button"
          >
            <RiCloseLine aria-hidden="true" className="size-5" />
          </button>
        ) : null
      }
      inputMode="search"
      inputRef={inputRef}
      onChange={onChange}
      startAdornment={<RiSearchLine aria-hidden="true" className="size-5" />}
      type="search"
      value={value}
    />
  );
}

type TextAreaInputProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'id' | 'rows'
> & {
  error?: string;
  helpText?: string;
  id: string;
  label: string;
  rows?: number;
};

export function TextAreaInput({
  className = '',
  defaultValue,
  error,
  helpText,
  id,
  label,
  maxLength,
  onChange,
  required,
  rows = 3,
  value,
  ...textareaProps
}: TextAreaInputProps) {
  const { translate } = useUiTranslator();
  const [uncontrolledCount, setUncontrolledCount] = useState(
    typeof defaultValue === 'string' ? defaultValue.length : 0,
  );
  const descriptionId = helpText ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy =
    [textareaProps['aria-describedby'], descriptionId, errorId]
      .filter(Boolean)
      .join(' ') || undefined;
  const characterCount =
    typeof value === 'string' ? value.length : uncontrolledCount;

  return (
    <div className="grid gap-space-1">
      <label className="text-body-strong text-ink" htmlFor={id}>
        {label}
        {required ? ` ${translate('(required)')}` : ''}
      </label>
      <textarea
        {...textareaProps}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className={`w-full rounded-md border bg-surface px-space-4 py-space-3 text-body text-ink outline-none focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-disabled ${error ? 'border-danger' : 'border-rule-strong'} ${className}`}
        defaultValue={defaultValue}
        id={id}
        maxLength={maxLength}
        onChange={(event) => {
          if (typeof value !== 'string') {
            setUncontrolledCount(event.currentTarget.value.length);
          }
          onChange?.(event);
        }}
        required={required}
        rows={Math.max(3, rows)}
        value={value}
      />
      {helpText ? (
        <p className="text-caption text-ink-muted" id={descriptionId}>
          {helpText}
        </p>
      ) : null}
      {error ? (
        <p className="text-caption text-danger" id={errorId}>
          {error}
        </p>
      ) : null}
      {maxLength !== undefined ? (
        <p className="text-caption text-ink-muted">
          {characterCount} / {maxLength}
        </p>
      ) : null}
    </div>
  );
}

function updateDigits(
  event: ChangeEvent<HTMLInputElement>,
  maximumLength: number,
  onChange?: ChangeEventHandler<HTMLInputElement>,
) {
  event.currentTarget.value = digitsOnly(
    event.currentTarget.value,
    maximumLength,
  );
  onChange?.(event);
}
