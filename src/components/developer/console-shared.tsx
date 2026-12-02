// Accessible forms and confirmations for the developer console.
'use client';

import { Banner } from '@/components/ui/feedback';
import { type DeveloperActionResult } from '@/core/developer/schemas';

export function ActionMessage({
  state,
}: {
  state: DeveloperActionResult | null;
}) {
  if (!state) return null;
  return (
    <Banner tone={state.ok ? 'success' : 'danger'}>
      <p>{state.message ?? 'Could not complete the request.'}</p>
      {!state.ok && state.referenceId ? (
        <p className="mt-space-2 text-caption">
          Reference ID: <code>{state.referenceId}</code>
        </p>
      ) : null}
      {!state.ok && state.fieldErrors ? (
        <ul className="mt-space-2 list-inside list-disc text-caption">
          {Object.entries(state.fieldErrors).map(([field, message]) => (
            <li key={field}>
              {field === 'form' ? message : `${field}: ${message}`}
            </li>
          ))}
        </ul>
      ) : null}
    </Banner>
  );
}
