// Load the P57 public contact email independently from the static marketing page.
'use client';

import { useEffect, useState } from 'react';
import { getPublicWebsiteSettingsAction } from '@/app/website-actions';
import type { ServerActionResult } from '@/core/actions/server-action';

type ContactState =
  | { status: 'loading' }
  | { status: 'ready'; email: string | null }
  | { status: 'error' };

export function WebsiteContactActions({
  settingsAction = getPublicWebsiteSettingsAction,
}: {
  settingsAction?: () => Promise<
    ServerActionResult<{
      contactEmail: string | null;
      enquiryHourlyLimit: number;
    }>
  >;
}) {
  const [state, setState] = useState<ContactState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    void settingsAction().then((result) => {
      if (!active) return;
      setState(
        result.ok
          ? { status: 'ready', email: result.data?.contactEmail ?? null }
          : { status: 'error' },
      );
    });
    return () => {
      active = false;
    };
  }, [settingsAction]);

  // Sits in the hero's button row; with no public email the enquiry button alone is enough, so no notice is shown.
  return (
    <>
      <a
        className="inline-flex min-h-12 items-center rounded-md border border-rule-strong bg-surface px-space-4 text-body-strong text-brand"
        href="#enquiry"
      >
        Send an Enquiry
      </a>
      {state.status === 'ready' && state.email ? (
        <a
          className="inline-flex min-h-12 items-center rounded-md px-space-4 text-body-strong text-brand underline underline-offset-4"
          href={`mailto:${state.email}`}
        >
          Talk to Us
        </a>
      ) : null}
    </>
  );
}
