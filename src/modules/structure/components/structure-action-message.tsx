// Show translated structure-action success and failure details.
'use client';

import type { ServerActionResult } from '@/core/actions/server-action';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';

export function StructureActionMessage({
  state,
}: {
  state: ServerActionResult<unknown> | null;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  if (!state) return null;
  return (
    <Banner tone={state.ok ? 'success' : 'danger'}>
      <p>{state.message ? translateFeedback(state.message) : null}</p>
      {!state.ok && state.referenceId ? (
        <p className="mt-space-2 text-caption">
          {t('Reference ID')}: <code>{state.referenceId}</code>
        </p>
      ) : null}
      {!state.ok && state.fieldErrors ? (
        <ul className="mt-space-2 list-inside list-disc text-caption">
          {Object.entries(state.fieldErrors).map(([field, message]) => (
            <li key={field}>{translateFeedback(message)}</li>
          ))}
        </ul>
      ) : null}
    </Banner>
  );
}
