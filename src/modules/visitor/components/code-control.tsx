// Validate, scan and check in one pre-approved visitor code at the gate.
'use client';

import { useCallback, useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import type { ServerActionResult } from '@/core/actions/server-action';
import { createComponentTranslator } from '@/core/i18n/catalogs/hi-components';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import { useLanguage } from '@/components/language-provider';
import { CodeInput } from '@/components/ui/specialized-inputs';
import { QrScanner } from './qr-scanner';
import type { VisitorFormAction } from './action-form';
import { getVisitorCodeStatusSource } from '../visitor-code-status';

function formatVisitorDateTime(
  value: string,
  locale: 'en' | 'hi',
  timeZone?: string,
) {
  return formatLocalizedDateTime(new Date(value), locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...(timeZone ? { timeZone } : {}),
  });
}

export function VisitorCodeControl({
  checkInAction,
  validateAction,
}: {
  checkInAction: VisitorFormAction;
  validateAction: VisitorFormAction;
}) {
  const { locale, translate } = useLanguage();
  const t = createComponentTranslator(locale, translate);
  const [code, setCode] = useState('');
  const [validation, setValidation] =
    useState<ServerActionResult<unknown> | null>(null);
  const [message, setMessage] = useState<{
    source: string;
    referenceId?: string;
  } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [pending, startTransition] = useTransition();
  const acceptScannedCode = useCallback((rawCode: string) => {
    setCode(rawCode);
    setValidation(null);
    setScanning(false);
  }, []);
  const data =
    validation?.ok && validation.data && typeof validation.data === 'object'
      ? validation.data
      : null;
  const reason =
    data && 'reason' in data && typeof data.reason === 'string'
      ? data.reason
      : null;
  const visitorName =
    data && 'visitor_name' in data && typeof data.visitor_name === 'string'
      ? data.visitor_name
      : null;
  const unitLabel =
    data && 'unit_label' in data && typeof data.unit_label === 'string'
      ? data.unit_label
      : null;
  const validFrom =
    data && 'valid_from' in data && typeof data.valid_from === 'string'
      ? data.valid_from
      : null;
  const validTo =
    data && 'valid_to' in data && typeof data.valid_to === 'string'
      ? data.valid_to
      : null;
  const timezone =
    data && 'timezone' in data && typeof data.timezone === 'string'
      ? data.timezone
      : 'UTC';
  const codeStatusSource = getVisitorCodeStatusSource(reason, validFrom);

  function validate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set('code', code);
    startTransition(async () => {
      setMessage(null);
      setValidation(await validateAction(formData));
    });
  }

  function checkIn() {
    const formData = new FormData();
    formData.set('code', code);
    startTransition(async () => {
      const result = await checkInAction(formData);
      setMessage({
        source: result.ok
          ? (result.message ?? 'Visitor checked in.')
          : result.message,
        ...(result.ok || !result.referenceId
          ? {}
          : { referenceId: result.referenceId }),
      });
      if (result.ok) {
        setCode('');
        setValidation(null);
      }
    });
  }

  return (
    <div className="grid gap-space-3">
      <form className="grid gap-space-3" onSubmit={validate}>
        <CodeInput
          id="visitor-code"
          label={t('Visitor Code')}
          name="code"
          onChange={(event) => {
            setCode(event.currentTarget.value);
            setValidation(null);
          }}
          required
          value={code}
        />
        <button
          className="min-h-14 rounded-md bg-brand px-space-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-focus"
          disabled={pending}
          type="submit"
        >
          {t('Check Code')}
        </button>
      </form>
      <button
        className="min-h-12 w-fit rounded-md border border-rule-strong px-space-3 font-semibold focus-visible:outline-2 focus-visible:outline-focus"
        onClick={() => setScanning((value) => !value)}
        type="button"
      >
        {scanning ? t('Stop Camera') : t('Scan QR Code')}
      </button>
      <QrScanner active={scanning} onCode={acceptScannedCode} />
      {validation ? (
        <p
          aria-live="polite"
          className={`text-body ${validation.ok && reason === 'valid' ? 'text-success' : 'text-danger'}`}
          role="status"
        >
          {validation.ok && reason === 'valid'
            ? t('Valid pre-approval for {visitor}.', {
                visitor: visitorName ?? t('visitor'),
              })
            : codeStatusSource
              ? t(codeStatusSource)
              : validation.ok
                ? t('This visitor code is invalid.')
                : `${t(validation.message)}${validation.referenceId ? ` ${t('Reference:')} ${validation.referenceId}` : ''}`}
        </p>
      ) : null}
      {validation?.ok && reason === 'valid' ? (
        <>
          <div className="grid gap-space-1 text-caption text-ink-muted">
            {unitLabel ? <p>{t('Unit: {unit}', { unit: unitLabel })}</p> : null}
            {validFrom && validTo ? (
              <p>
                {t('Valid {from} – {to}', {
                  from: formatVisitorDateTime(validFrom, locale, timezone),
                  to: formatVisitorDateTime(validTo, locale, timezone),
                })}
              </p>
            ) : null}
          </div>
          <button
            className="min-h-14 rounded-md bg-brand px-space-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-focus"
            disabled={pending}
            onClick={checkIn}
            type="button"
          >
            {t('Check In Visitor')}
          </button>
        </>
      ) : null}
      {message ? (
        <p
          aria-live="polite"
          className="text-body text-ink-muted"
          role="status"
        >
          {t(message.source)}
          {message.referenceId
            ? ` ${t('Reference:')} ${message.referenceId}`
            : ''}
        </p>
      ) : null}
    </div>
  );
}
