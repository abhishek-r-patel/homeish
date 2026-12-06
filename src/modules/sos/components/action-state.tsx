// Run SOS server actions with persistent client feedback and safe refresh behavior.
'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { ServerActionResult } from '@/core/actions/server-action';
import { useUiTranslator } from '@/components/ui/language';
import type { ModuleFormAction } from '@/components/ui/module-action-form';

type ActionResult = ServerActionResult<unknown>;

export function useSosAction(action: ModuleFormAction) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  function run(input: unknown, onSaved?: (result: ActionResult) => void) {
    const form = new FormData();
    form.set('input', JSON.stringify(input));
    setResult(null);
    startTransition(async () => {
      try {
        const response = await action(form);
        setResult(response);
        if (response.ok) {
          onSaved?.(response);
          router.refresh();
        }
      } catch {
        setResult({
          ok: false,
          code: 'INTERNAL_ERROR',
          message:
            'Could not reach the server. Retry, and call an emergency number if you need help now.',
        });
      }
    });
  }
  return { pending, result, run, reset: () => setResult(null) };
}

export function ActionMessage({ result }: { result: ActionResult | null }) {
  const { translate: t, translateFeedback } = useUiTranslator();
  if (!result) return null;
  return (
    <p
      role={result.ok ? 'status' : 'alert'}
      className={`text-caption ${result.ok ? 'text-ink-muted' : 'text-danger'}`}
    >
      {result.message ? translateFeedback(result.message) : null}
      {!result.ok && result.referenceId
        ? ` ${t('Reference: {id}', { id: result.referenceId })}`
        : ''}
    </p>
  );
}
