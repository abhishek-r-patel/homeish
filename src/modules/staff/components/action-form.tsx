// Submit staff forms through server actions and render accessible feedback.
'use client';

import { useUiTranslator } from '@/components/ui/language';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { ServerActionResult } from '@/core/actions/server-action';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { UnsavedChangesPrompt, useUnsavedChanges } from '@/components/ui/forms';

export type StaffFormAction = (
  formData: FormData,
) => Promise<ServerActionResult<unknown>>;

export function StaffActionForm({
  action,
  children,
  className = 'grid min-w-0 gap-space-3',
  confirmMessage,
  confirmVariant,
  input,
  requestIdStorageKey,
  submitLabel,
  submitVariant = 'primary',
  protectUnsavedChanges = true,
}: {
  action: StaffFormAction;
  children: ReactNode;
  className?: string;
  confirmMessage?: string;
  confirmVariant?: 'primary' | 'destructive';
  input: (formData: FormData) => unknown;
  requestIdStorageKey?: string | ((formData: FormData) => string);
  submitLabel: string;
  submitVariant?: 'primary' | 'secondary' | 'destructive';
  protectUnsavedChanges?: boolean;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  const router = useRouter();
  const confirmationId = useId();
  const pendingFormData = useRef<FormData | null>(null);
  const [pending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const unsavedChanges = useUnsavedChanges(dirty && protectUnsavedChanges);
  const [result, setResult] = useState<ServerActionResult<unknown> | null>(
    null,
  );
  const [localError, setLocalError] = useState<string | null>(null);

  function execute(formData: FormData) {
    if (formData.get('uploadPending') === 'true') {
      setLocalError('Wait for the staff photo to finish uploading.');
      return;
    }
    let payload: unknown;
    let activeRequestIdStorageKey: string | null = null;
    try {
      payload = input(formData);
      if (requestIdStorageKey) {
        activeRequestIdStorageKey =
          typeof requestIdStorageKey === 'function'
            ? requestIdStorageKey(formData)
            : requestIdStorageKey;
        const requestId =
          sessionStorage.getItem(activeRequestIdStorageKey) ??
          crypto.randomUUID();
        sessionStorage.setItem(activeRequestIdStorageKey, requestId);
        if (typeof payload !== 'object' || payload === null) {
          throw new Error('The staff request could not be prepared.');
        }
        payload = { ...payload, requestId };
      }
      formData.set('input', JSON.stringify(payload));
    } catch (error) {
      setLocalError(
        error instanceof Error
          ? error.message
          : 'The staff details could not be prepared.',
      );
      return;
    }
    setLocalError(null);
    startTransition(async () => {
      try {
        const nextResult = await action(formData);
        setResult(nextResult);
        if (nextResult.ok) {
          setDirty(false);
          if (activeRequestIdStorageKey) {
            try {
              sessionStorage.removeItem(activeRequestIdStorageKey);
            } catch {
              setLocalError(
                'Saved, but the retry key could not be cleared. Refresh before registering another staff member.',
              );
            }
          }
          router.refresh();
        }
      } catch {
        setLocalError(
          'Could not reach the server. Your details remain here; reconnect and retry.',
        );
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    if (formData.get('uploadPending') === 'true') {
      setLocalError('Wait for the staff photo to finish uploading.');
      return;
    }
    if (confirmMessage) {
      pendingFormData.current = formData;
      setConfirmOpen(true);
      return;
    }
    execute(formData);
  }

  function confirmAction() {
    const formData = pendingFormData.current;
    pendingFormData.current = null;
    setConfirmOpen(false);
    if (formData) execute(formData);
  }

  function changeConfirmationOpen(open: boolean) {
    setConfirmOpen(open);
    if (!open) pendingFormData.current = null;
  }

  return (
    <>
      <form
        className={className}
        onChange={() => setDirty(true)}
        onSubmit={submit}
      >
        {children}
        {localError ? (
          <p className="text-caption text-danger" role="alert">
            {translateFeedback(localError)}
          </p>
        ) : null}
        {result ? (
          <p
            className={`text-caption ${result.ok ? 'text-ink-muted' : 'text-danger'}`}
            role={result.ok ? 'status' : 'alert'}
          >
            {result.message ? translateFeedback(result.message) : null}
            {!result.ok && result.referenceId
              ? ` ${t('Reference: {id}', { id: result.referenceId })}`
              : ''}
            {!result.ok && result.fieldErrors
              ? ` ${Object.values(result.fieldErrors).map(translateFeedback).join(' ')}`
              : ''}
          </p>
        ) : null}
        <Button
          disabled={pending}
          loading={pending}
          type="submit"
          variant={submitVariant}
        >
          {submitLabel}
        </Button>
      </form>
      {confirmMessage ? (
        <ConfirmDialog
          actionLabel={submitLabel}
          description={confirmMessage}
          id={confirmationId}
          onConfirm={confirmAction}
          onOpenChange={changeConfirmationOpen}
          open={confirmOpen}
          title={submitLabel}
          variant={
            confirmVariant ??
            (submitVariant === 'destructive' ? 'destructive' : 'primary')
          }
        />
      ) : null}
      <UnsavedChangesPrompt
        id={`${confirmationId}-unsaved`}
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
