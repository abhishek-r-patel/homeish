// Submit notice forms through server actions and show the expected feedback.
'use client';

import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { ServerActionResult } from '@/core/actions/server-action';
import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import { ValidationError } from '@/core/errors';
import { ConfirmDialog } from '@/components/ui/dialog';
import { UnsavedChangesPrompt, useUnsavedChanges } from '@/components/ui/forms';

export type NoticeFormAction = (
  formData: FormData,
) => Promise<ServerActionResult<unknown>>;

export function NoticeActionForm({
  action,
  children,
  className = 'grid min-w-0 grid-cols-1 gap-space-4',
  confirmMessage,
  confirmVariant,
  input,
  noValidate = false,
  onSuccess,
  refresh = true,
  submitLabel,
  submitVariant = 'primary',
}: {
  action: NoticeFormAction;
  children?: ReactNode;
  className?: string;
  confirmMessage?: string;
  confirmVariant?: 'primary' | 'destructive';
  input: (formData: FormData) => unknown;
  noValidate?: boolean;
  onSuccess?: (data: unknown) => void;
  refresh?: boolean;
  submitLabel: string;
  submitVariant?: 'primary' | 'secondary' | 'destructive';
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  const router = useRouter();
  const confirmationId = useId();
  const pendingFormData = useRef<FormData | null>(null);
  const [pending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const unsavedChanges = useUnsavedChanges(dirty);
  const [result, setResult] = useState<ServerActionResult<unknown> | null>(
    null,
  );
  const [localError, setLocalError] = useState<string | null>(null);

  function execute(formData: FormData) {
    if (formData.get('uploadPending') === 'true') {
      setLocalError('Wait for the attachment to finish uploading.');
      return;
    }
    try {
      formData.set('input', JSON.stringify(input(formData)));
    } catch (error) {
      setLocalError(
        error instanceof ValidationError
          ? (Object.values(error.fieldErrors ?? {})[0] ?? error.message)
          : 'The notice could not be prepared. Check the form.',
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
          onSuccess?.(nextResult.data);
          if (refresh) router.refresh();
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
      setLocalError('Wait for the attachment to finish uploading.');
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
        noValidate={noValidate}
      >
        {children}
        {localError ? (
          <p className="text-caption text-danger" role="alert">
            {translateFeedback(localError)}
          </p>
        ) : null}
        {result ? (
          <div
            className={`grid gap-space-2 text-caption ${result.ok ? 'text-ink-muted' : 'text-danger'}`}
            role={result.ok ? 'status' : 'alert'}
          >
            <p>
              {result.message ? translateFeedback(result.message) : null}
              {!result.ok && result.referenceId
                ? ` ${t('Reference: {id}', { id: result.referenceId })}`
                : ''}
            </p>
            {!result.ok && result.fieldErrors ? (
              <ul className="list-disc pl-space-5">
                {Object.entries(result.fieldErrors).map(([field, message]) => (
                  <li key={field}>{translateFeedback(message)}</li>
                ))}
              </ul>
            ) : null}
          </div>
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
