// Share accessible action feedback and retry identifiers across module forms.
'use client';
import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { ZodError } from 'zod';
import type { ServerActionResult } from '@/core/actions/server-action';
import { ValidationError } from '@/core/errors';
import { Button } from './button';
import { ConfirmDialog } from './dialog';
import { Toast } from './feedback';
import { UnsavedChangesPrompt, useUnsavedChanges } from './forms';
import { useUiTranslator } from './language';

export type ModuleFormAction = (
  formData: FormData,
) => Promise<ServerActionResult<unknown>>;

export function ModuleActionForm({
  action,
  children,
  formId,
  hideSubmitButton = false,
  input,
  submitLabel,
  idempotent = false,
  confirmMessage,
  confirmReason,
  confirmVariant = 'destructive',
  onSaved,
  onDirtyChange,
  onPendingChange,
  refresh = true,
  submitDisabled = false,
  successFeedback = 'persistent',
}: {
  action: ModuleFormAction;
  children: ReactNode;
  formId?: string;
  hideSubmitButton?: boolean;
  input: (formData: FormData, clientRequestId: string | null) => unknown;
  submitLabel: string;
  idempotent?: boolean;
  confirmMessage?: string;
  confirmReason?: {
    field: string;
    helpText?: string;
    label: string;
    maxLength?: number;
    minLength?: number;
  };
  confirmVariant?: 'primary' | 'destructive';
  onSaved?: (data: unknown, message?: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onPendingChange?: (pending: boolean) => void;
  refresh?: boolean;
  submitDisabled?: boolean;
  successFeedback?: 'persistent' | 'toast';
}) {
  const { translate, translateFeedback } = useUiTranslator();
  const router = useRouter();
  const confirmationId = useId();
  const retryId = useRef<string | null>(null);
  const inFlight = useRef(false);
  const pendingFormData = useRef<FormData | null>(null);
  const [pending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const unsavedChanges = useUnsavedChanges(dirty);
  const [result, setResult] = useState<ServerActionResult<unknown> | null>(
    null,
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  useEffect(() => {
    onPendingChange?.(pending);
  }, [onPendingChange, pending]);

  function execute(formData: FormData) {
    if (inFlight.current) return;
    try {
      if (idempotent) retryId.current ??= crypto.randomUUID();
      let payload = input(formData, idempotent ? retryId.current : null);
      if (idempotent) {
        if (typeof payload !== 'object' || payload === null) {
          throw new Error('The request could not be prepared.');
        }
        payload = { ...payload, clientRequestId: retryId.current };
      }
      formData.set('input', JSON.stringify(payload));
    } catch (error) {
      setLocalError(
        error instanceof ZodError
          ? error.issues[0]?.message
            ? error.issues[0].message
            : 'Check the form details and retry.'
          : error instanceof ValidationError
            ? (Object.values(error.fieldErrors ?? {})[0] ?? error.message)
            : 'Check the form details and retry.',
      );
      return;
    }
    setLocalError(null);
    setResult(null);
    setToastMessage(null);
    inFlight.current = true;
    startTransition(async () => {
      try {
        const response = await action(formData);
        setResult(response);
        if (response.ok) {
          if (successFeedback === 'toast' && response.message) {
            setToastMessage(response.message);
          }
          retryId.current = null;
          setDirty(false);
          onDirtyChange?.(false);
          onSaved?.(response.data, response.message);
          if (refresh) router.refresh();
        }
      } catch {
        setLocalError(
          'Could not reach the server. Your details remain here; reconnect and retry.',
        );
      } finally {
        inFlight.current = false;
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const formData = new FormData(event.currentTarget);
    if (formData.get('uploadPending') === 'true') {
      setLocalError('Wait for the upload to finish.');
      return;
    }
    if (confirmMessage) {
      pendingFormData.current = formData;
      setConfirmOpen(true);
      return;
    }
    execute(formData);
  }

  function confirmAction(reason: string | null) {
    const formData = pendingFormData.current;
    pendingFormData.current = null;
    setConfirmOpen(false);
    if (!formData) return;
    if (confirmReason && reason !== null) {
      formData.set(confirmReason.field, reason);
    }
    execute(formData);
  }

  function changeConfirmationOpen(open: boolean) {
    setConfirmOpen(open);
    if (!open) {
      pendingFormData.current = null;
    }
  }

  return (
    <>
      <form
        aria-busy={pending || undefined}
        className="grid min-w-0 grid-cols-1 gap-space-3"
        id={formId}
        onChange={() => {
          setDirty(true);
          onDirtyChange?.(true);
        }}
        onSubmit={submit}
      >
        {children}
        {localError ? (
          <p role="alert" className="text-caption text-danger">
            {translateFeedback(localError)}
          </p>
        ) : null}
        {result && (!result.ok || successFeedback === 'persistent') ? (
          <div
            role={result.ok ? 'status' : 'alert'}
            className={`grid gap-space-2 text-caption ${result.ok ? 'text-ink-muted' : 'text-danger'}`}
          >
            <p>
              {result.message ? translateFeedback(result.message) : null}
              {!result.ok && result.referenceId
                ? ` ${translate('Reference: {id}', { id: result.referenceId })}`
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
        {hideSubmitButton ? null : (
          <Button
            type="submit"
            disabled={pending || submitDisabled}
            loading={pending}
          >
            {submitLabel}
          </Button>
        )}
      </form>
      {confirmMessage ? (
        <ConfirmDialog
          actionLabel={submitLabel}
          description={confirmMessage}
          id={confirmationId}
          onConfirm={confirmAction}
          onOpenChange={changeConfirmationOpen}
          open={confirmOpen}
          reasonHelpText={confirmReason?.helpText}
          reasonLabel={confirmReason?.label}
          reasonMaxLength={confirmReason?.maxLength}
          reasonMinLength={confirmReason?.minLength}
          requiresReason={Boolean(confirmReason)}
          title={submitLabel}
          variant={confirmVariant}
        />
      ) : null}
      <UnsavedChangesPrompt
        id={`${confirmationId}-unsaved`}
        onCancel={unsavedChanges.cancelNavigation}
        onLeave={() => {
          setDirty(false);
          onDirtyChange?.(false);
          unsavedChanges.confirmNavigation();
        }}
        open={unsavedChanges.isPromptOpen}
      />
      {toastMessage ? (
        <Toast
          message={translateFeedback(toastMessage)}
          onDismiss={() => setToastMessage(null)}
        />
      ) : null}
    </>
  );
}
