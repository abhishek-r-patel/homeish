// Confirm access-changing tenancy decisions and report truthfully on failure.
'use client';

import { useId, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ZodError } from 'zod';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { useTenancyPresentation } from './presentation';

export function TenancyConfirmation({
  action,
  input,
  label,
  description,
  requiresReason = false,
  destructive = false,
}: {
  action: ModuleFormAction;
  input: (reason: string | null) => unknown;
  label: string;
  description: string;
  requiresReason?: boolean;
  destructive?: boolean;
}) {
  const { translateFeedback } = useTenancyPresentation();
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="grid gap-space-2">
      <Button
        variant={destructive ? 'destructive' : 'secondary'}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      {message ? (
        <p role="status" className="text-caption text-ink-muted">
          {translateFeedback(message)}
        </p>
      ) : null}
      <ConfirmDialog
        id={id}
        open={open}
        onOpenChange={setOpen}
        loading={pending}
        title={label}
        actionLabel={label}
        description={description}
        requiresReason={requiresReason}
        variant={destructive ? 'destructive' : 'primary'}
        error={error ? translateFeedback(error) : undefined}
        onConfirm={(reason) => {
          setError(undefined);
          startTransition(async () => {
            try {
              const form = new FormData();
              form.set('input', JSON.stringify(input(reason)));
              const result = await action(form);
              if (!result.ok) {
                setError(
                  `${result.message}${result.referenceId ? ` Reference: ${result.referenceId}` : ''}`,
                );
                return;
              }
              setMessage(result.message ?? 'Change saved.');
              setOpen(false);
              router.refresh();
            } catch (cause) {
              setError(
                cause instanceof ZodError
                  ? (cause.issues[0]?.message ??
                      'Check the decision details and retry.')
                  : 'Could not reach the server. Your decision is not confirmed; reconnect and retry.',
              );
            }
          });
        }}
      />
    </div>
  );
}
