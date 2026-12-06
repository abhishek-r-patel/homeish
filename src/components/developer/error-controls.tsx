// Accessible forms and confirmations for the developer console.
'use client';

import { setErrorStatusAction } from '@/app/developer/account-actions';
import { Button } from '@/components/ui/button';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { type DeveloperActionResult } from '@/core/developer/schemas';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { ActionMessage } from './console-shared';

export function ErrorStatusControl({
  errorId,
  currentStatus,
}: {
  errorId: string;
  currentStatus: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState('');
  if (currentStatus !== 'open') return null;

  function setStatus(status: 'resolved' | 'ignored') {
    const formData = new FormData();
    formData.set('errorId', errorId);
    formData.set('status', status);
    formData.set('note', note);
    startTransition(async () => {
      const result = await setErrorStatusAction(formData);
      setState(result);
      if (result.ok) {
        setNote('');
        router.refresh();
      }
    });
  }

  return (
    <div className="grid gap-space-2">
      {state ? <ActionMessage state={state} /> : null}
      <TextAreaInput
        id={`error-note-${errorId}`}
        label="Note (Optional)"
        maxLength={500}
        onChange={(event) => setNote(event.currentTarget.value)}
        value={note}
      />
      <div className="flex flex-wrap gap-space-2">
        <Button
          disabled={pending}
          onClick={() => setStatus('resolved')}
          variant="secondary"
        >
          Resolve
        </Button>
        <Button
          disabled={pending}
          onClick={() => setStatus('ignored')}
          variant="tertiary"
        >
          Ignore
        </Button>
      </div>
    </div>
  );
}
