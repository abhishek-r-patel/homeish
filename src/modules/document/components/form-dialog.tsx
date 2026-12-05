// Open short document forms on demand and protect unfinished edits.
'use client';

import type { ReactNode } from 'react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormDialog } from '@/components/ui/dialog';
import { Toast } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';

type DocumentFormLifecycle = {
  onDirtyChange: (dirty: boolean) => void;
  onPendingChange: (pending: boolean) => void;
  onSaved: (message?: string) => void;
};

export function DocumentFormDialog({
  actionLabel,
  children,
  description,
  title,
  triggerVariant = 'secondary',
}: {
  actionLabel: string;
  children: (lifecycle: DocumentFormLifecycle) => ReactNode;
  description?: ReactNode;
  title: string;
  triggerVariant?: 'primary' | 'secondary';
}) {
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const { translateFeedback } = useUiTranslator();
  const formId = useId();

  function close(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setDirty(false);
      setPending(false);
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)} variant={triggerVariant}>
        {actionLabel}
      </Button>
      {open ? (
        <FormDialog
          description={description}
          dirty={dirty}
          id={formId}
          onOpenChange={close}
          open={open}
          pending={pending}
          title={title}
        >
          {children({
            onDirtyChange: setDirty,
            onPendingChange: setPending,
            onSaved: (message) => {
              setSuccessMessage(message ?? null);
              close(false);
            },
          })}
        </FormDialog>
      ) : null}
      {successMessage ? (
        <Toast
          message={translateFeedback(successMessage)}
          onDismiss={() => setSuccessMessage(null)}
        />
      ) : null}
    </>
  );
}
