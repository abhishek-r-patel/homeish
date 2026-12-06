// BoardUI-derived React Aria dialog adapter with Homeish's responsive sheet API.
'use client';

import {
  Dialog as AriaDialog,
  Heading,
  Modal,
  ModalOverlay,
} from 'react-aria-components';
import { RiCloseLine } from '@remixicon/react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent, ReactNode, RefObject } from 'react';
import { Button } from './button';
import { TextAreaInput } from './specialized-inputs';
import { useUiTranslator } from './language';

type DialogProps = {
  children: ReactNode;
  className?: string;
  closeDisabled?: boolean;
  description?: ReactNode;
  id: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  size?: 'narrow' | 'wide';
  title: string;
};

export type FormDialogProps = {
  children: ReactNode;
  description?: ReactNode;
  dirty: boolean;
  id: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  pending?: boolean;
  title: string;
};

function subscribeToHydration() {
  return () => {};
}

export function Dialog({
  children,
  className = '',
  closeDisabled = false,
  description,
  id,
  initialFocusRef,
  onOpenChange,
  open,
  size = 'narrow',
  title,
}: DialogProps) {
  const { translate } = useUiTranslator();
  const widthClass =
    size === 'wide' ? 'max-w-content-default' : 'max-w-content-narrow';
  const ariaDialogRef = useRef<HTMLDivElement>(null);
  const isHydrated = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );

  useEffect(() => {
    if (open) {
      initialFocusRef?.current?.focus();
      ariaDialogRef.current?.setAttribute('aria-modal', 'true');
    }
  }, [initialFocusRef, open]);

  const content = (
    <>
      <div className="mx-auto mb-space-4 h-1 w-12 rounded-full bg-rule-strong medium:hidden" />
      <header className="mb-space-4 flex items-start justify-between gap-space-3">
        <Heading
          className="text-heading font-semibold"
          id={`${id}-title`}
          slot="title"
        >
          {title}
        </Heading>
        <Button
          aria-label={translate('Close dialog')}
          disabled={closeDisabled}
          iconOnly
          leadingIcon={<RiCloseLine aria-hidden="true" />}
          onClick={() => onOpenChange(false)}
          variant="tertiary"
        />
      </header>
      {description ? (
        <div
          className="mb-space-4 text-body text-ink-muted"
          id={`${id}-description`}
        >
          {description}
        </div>
      ) : null}
      {children}
    </>
  );

  if (!isHydrated) {
    return open ? (
      <dialog
        aria-describedby={description ? `${id}-description` : undefined}
        aria-labelledby={`${id}-title`}
        aria-modal="true"
        className={`fixed inset-x-0 bottom-0 m-0 max-h-overlay-max w-full max-w-none overflow-y-auto rounded-t-lg rounded-b-none border border-rule bg-surface p-space-5 text-ink shadow-overlay medium:inset-x-auto medium:bottom-auto medium:left-1/2 medium:top-1/2 medium:-translate-y-1/2 medium:rounded-lg ${size === 'wide' ? 'medium:max-w-content-default' : 'medium:max-w-content-narrow'} ${className}`}
        onCancel={(event) => {
          event.preventDefault();
          if (!closeDisabled) {
            onOpenChange(false);
          }
        }}
        open
      >
        {content}
      </dialog>
    ) : null;
  }

  return (
    <ModalOverlay
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 medium:items-center medium:p-space-5"
      isDismissable={!closeDisabled}
      isKeyboardDismissDisabled={closeDisabled}
      isOpen={open}
      onOpenChange={onOpenChange}
    >
      <Modal className={`w-full ${widthClass} outline-none`}>
        <AriaDialog
          aria-describedby={description ? `${id}-description` : undefined}
          aria-labelledby={`${id}-title`}
          className={`max-h-overlay-max w-full overflow-y-auto rounded-t-lg rounded-b-none border border-rule bg-surface p-space-5 text-ink shadow-overlay outline-none medium:rounded-lg ${className}`}
          ref={ariaDialogRef}
        >
          {content}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}

export function FormDialog({
  children,
  description,
  dirty,
  id,
  onOpenChange,
  open,
  pending = false,
  title,
}: FormDialogProps) {
  const { translate } = useUiTranslator();
  const [discardOpen, setDiscardOpen] = useState(false);
  const stayRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (discardOpen) stayRef.current?.focus();
  }, [discardOpen]);

  function requestOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      onOpenChange(true);
      return;
    }
    if (pending) return;
    if (dirty) {
      setDiscardOpen(true);
      return;
    }
    onOpenChange(false);
  }

  return (
    <Dialog
      closeDisabled={pending || discardOpen}
      description={description}
      id={id}
      initialFocusRef={stayRef}
      onOpenChange={requestOpenChange}
      open={open}
      title={title}
    >
      <div hidden={discardOpen}>{children}</div>
      {discardOpen ? (
        <section
          aria-labelledby={`${id}-discard-title`}
          className="grid gap-space-4"
        >
          <h3 className="text-heading font-semibold" id={`${id}-discard-title`}>
            {translate('Leave Without Saving?')}
          </h3>
          <p className="text-body text-ink-muted">
            {translate('Your changes will be lost.')}
          </p>
          <div className="flex flex-col-reverse gap-space-2 medium:flex-row medium:justify-end">
            <Button
              buttonRef={stayRef}
              onClick={() => setDiscardOpen(false)}
              variant="secondary"
            >
              {translate('Cancel')}
            </Button>
            <Button
              onClick={() => {
                setDiscardOpen(false);
                onOpenChange(false);
              }}
            >
              {translate('Leave')}
            </Button>
          </div>
        </section>
      ) : null}
    </Dialog>
  );
}

export type ConfirmDialogProps = {
  actionLabel: string;
  description: ReactNode;
  error?: string;
  id: string;
  loading?: boolean;
  onConfirm: (reason: string | null) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  requiresReason?: boolean;
  reasonHelpText?: string;
  reasonLabel?: string;
  reasonMaxLength?: number;
  reasonMinLength?: number;
  title: string;
  variant?: 'primary' | 'destructive';
};

type ConfirmDialogFormProps = {
  actionLabel: string;
  cancelRef: RefObject<HTMLButtonElement | null>;
  error?: string;
  id: string;
  loading: boolean;
  onCancel: () => void;
  onConfirm: (reason: string | null) => void;
  requiresReason: boolean;
  reasonHelpText?: string;
  reasonLabel: string;
  reasonMaxLength: number;
  reasonMinLength?: number;
  variant: 'primary' | 'destructive';
};

function ConfirmDialogForm({
  actionLabel,
  cancelRef,
  error,
  id,
  loading,
  onCancel,
  onConfirm,
  requiresReason,
  reasonHelpText,
  reasonLabel,
  reasonMaxLength,
  reasonMinLength,
  variant,
}: ConfirmDialogFormProps) {
  const { translate } = useUiTranslator();
  const [reason, setReason] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || (requiresReason && !reason.trim())) {
      return;
    }
    onConfirm(requiresReason ? reason.trim() : null);
  }

  return (
    <form className="grid gap-space-4" onSubmit={submit}>
      {requiresReason ? (
        <TextAreaInput
          id={`${id}-reason`}
          helpText={reasonHelpText}
          label={reasonLabel}
          maxLength={reasonMaxLength}
          minLength={reasonMinLength}
          onChange={(event) => setReason(event.currentTarget.value)}
          required
          value={reason}
        />
      ) : null}
      {error ? (
        <p className="text-body text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col-reverse gap-space-2 medium:flex-row medium:justify-end">
        <Button
          disabled={loading}
          buttonRef={cancelRef}
          onClick={onCancel}
          variant="secondary"
        >
          {translate('Cancel')}
        </Button>
        <Button
          disabled={requiresReason && !reason.trim()}
          loading={loading}
          type="submit"
          variant={variant}
        >
          {actionLabel}
        </Button>
      </div>
    </form>
  );
}

export function ConfirmDialog({
  actionLabel,
  description,
  error,
  id,
  loading = false,
  onConfirm,
  onOpenChange,
  open,
  requiresReason = false,
  reasonHelpText,
  reasonLabel,
  reasonMaxLength = 500,
  reasonMinLength,
  title,
  variant = 'destructive',
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const { translate } = useUiTranslator();

  function close() {
    if (loading) {
      return;
    }
    onOpenChange(false);
  }

  return (
    <Dialog
      closeDisabled={loading}
      description={description}
      id={id}
      initialFocusRef={cancelRef}
      onOpenChange={(nextOpen) => (nextOpen ? onOpenChange(true) : close())}
      open={open}
      title={title}
    >
      {open ? (
        <ConfirmDialogForm
          actionLabel={actionLabel}
          cancelRef={cancelRef}
          error={error}
          id={id}
          loading={loading}
          onCancel={close}
          onConfirm={onConfirm}
          requiresReason={requiresReason}
          reasonHelpText={reasonHelpText}
          reasonLabel={reasonLabel ?? translate('Reason')}
          reasonMaxLength={reasonMaxLength}
          reasonMinLength={reasonMinLength}
          variant={variant}
        />
      ) : null}
    </Dialog>
  );
}
