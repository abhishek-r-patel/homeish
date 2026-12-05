// Show server-action validation and status feedback beside visitor forms.
'use client';

import { useLanguage } from '@/components/language-provider';
import { CodeDisplay } from '@/components/ui/identity-display';
import type { ServerActionResult } from '@/core/actions/server-action';
import { createComponentTranslator } from '@/core/i18n/catalogs/hi-components';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import Image from 'next/image';
import type { FormEvent, ReactNode } from 'react';
import { useId, useRef, useState, useTransition } from 'react';
import { GuestPassShare, type GuestPassShareAction } from './guest-pass-share';
import { UnsavedChangesPrompt, useUnsavedChanges } from '@/components/ui/forms';

export type VisitorFormAction = (
  formData: FormData,
) => Promise<ServerActionResult<unknown>>;

type VisitorApprovalView = {
  id?: string;
  code: string;
  qrCode: string;
  societyName?: string;
  timezone?: string;
  valid_from?: string;
  valid_to?: string;
  visitor_name?: string;
};

function isVisitorApprovalView(value: unknown): value is VisitorApprovalView {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof value.code === 'string' &&
    'qrCode' in value &&
    typeof value.qrCode === 'string' &&
    (!('id' in value) || typeof value.id === 'string') &&
    (!('societyName' in value) || typeof value.societyName === 'string') &&
    (!('visitor_name' in value) || typeof value.visitor_name === 'string') &&
    (!('valid_from' in value) || typeof value.valid_from === 'string') &&
    (!('valid_to' in value) || typeof value.valid_to === 'string') &&
    (!('timezone' in value) || typeof value.timezone === 'string')
  );
}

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

export function VisitorActionForm({
  action,
  children,
  className,
  preApprovalShareAction,
  protectUnsavedChanges = true,
  requestIdStorageKey,
}: {
  action: VisitorFormAction;
  children: ReactNode;
  className?: string;
  preApprovalShareAction?: GuestPassShareAction;
  protectUnsavedChanges?: boolean;
  requestIdStorageKey?: string;
}) {
  const { locale, translate } = useLanguage();
  const t = createComponentTranslator(locale, translate);
  const promptId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [result, setResult] = useState<ServerActionResult<unknown> | null>(
    null,
  );
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [pending, startTransition] = useTransition();
  const [dirty, setDirty] = useState(false);
  const unsavedChanges = useUnsavedChanges(dirty && protectUnsavedChanges);
  const approval =
    result?.ok && isVisitorApprovalView(result.data) ? result.data : null;

  function startAnotherEntry() {
    try {
      if (requestIdStorageKey) sessionStorage.removeItem(requestIdStorageKey);
      formRef.current?.reset();
      setResult(null);
      setFormMessage(null);
      setCompleted(false);
      setDirty(false);
    } catch {
      setFormMessage(
        'Could not clear the saved retry key. Refresh the page before creating another entry.',
      );
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (completed) {
      setFormMessage('This visitor entry is already saved. Start a new entry.');
      return;
    }
    const formData = new FormData(event.currentTarget);
    if (formData.get('photoUploadPending') === 'true') {
      setFormMessage('Wait for the visitor photo upload to finish.');
      return;
    }
    if (requestIdStorageKey && formData.has('clientRequestId')) {
      try {
        const requestId =
          sessionStorage.getItem(requestIdStorageKey) ?? crypto.randomUUID();
        sessionStorage.setItem(requestIdStorageKey, requestId);
        formData.set('clientRequestId', requestId);
      } catch {
        setFormMessage(
          'Could not safely prepare the visitor request. Check browser storage and retry.',
        );
        return;
      }
    }
    setFormMessage(null);
    startTransition(async () => {
      try {
        const actionResult = await action(formData);
        setResult(actionResult);
        if (actionResult.ok) setDirty(false);
        if (actionResult.ok && requestIdStorageKey) {
          setCompleted(true);
          try {
            sessionStorage.removeItem(requestIdStorageKey);
          } catch {
            setFormMessage(
              'The request was saved, but its retry key could not be cleared. Do not submit this entry again.',
            );
          }
        }
      } catch {
        setFormMessage(
          'Could not reach the server. Your details remain here; reconnect and retry.',
        );
      }
    });
  }

  return (
    <>
      <form
        className={className}
        onChange={() => setDirty(true)}
        onSubmit={submit}
        ref={formRef}
      >
        {children}
        {completed ? (
          <button
            className="min-h-12 w-fit rounded-md border border-rule-strong px-space-4 font-semibold"
            onClick={startAnotherEntry}
            type="button"
          >
            {t('Log another visitor')}
          </button>
        ) : null}
        {formMessage ? (
          <p
            aria-live="polite"
            className="text-caption text-danger"
            role="status"
          >
            {t(formMessage)}
          </p>
        ) : null}
        {result ? (
          <p
            aria-live="polite"
            className={`text-caption ${result.ok ? 'text-ink-muted' : 'text-danger'}`}
            role="status"
          >
            {result.message ? t(result.message) : ''}
            {!result.ok && result.referenceId
              ? ` ${t('Reference:')} ${result.referenceId}`
              : ''}
          </p>
        ) : null}
        {approval ? (
          preApprovalShareAction &&
          approval.id &&
          approval.societyName &&
          approval.timezone &&
          approval.valid_from &&
          approval.valid_to &&
          approval.visitor_name ? (
            <GuestPassShare
              action={preApprovalShareAction}
              details={{
                id: approval.id,
                code: approval.code,
                societyName: approval.societyName,
                timezone: approval.timezone,
                validFrom: approval.valid_from,
                validTo: approval.valid_to,
                visitorName: approval.visitor_name,
              }}
              qrCode={approval.qrCode}
            />
          ) : (
            <CodeDisplay
              label={t('Entry code for {visitor}', {
                visitor: approval.visitor_name ?? t('visitor'),
              })}
              qrCode={
                <Image
                  alt={t('QR code for the visitor entry code')}
                  height={192}
                  src={approval.qrCode}
                  unoptimized
                  width={192}
                />
              }
              singleUse
              validity={
                approval.valid_to
                  ? t('Valid until {date}', {
                      date: formatVisitorDateTime(
                        approval.valid_to,
                        locale,
                        approval.timezone,
                      ),
                    })
                  : undefined
              }
              value={approval.code}
            />
          )
        ) : null}
        <span aria-live="polite" className="sr-only" role="status">
          {pending ? t('Working…') : ''}
        </span>
      </form>
      <UnsavedChangesPrompt
        id={`${promptId}-unsaved`}
        onCancel={unsavedChanges.cancelNavigation}
        onLeave={() => {
          setDirty(false);
          unsavedChanges.confirmNavigation();
        }}
        open={unsavedChanges.isPromptOpen}
      />
    </>
  );
}
