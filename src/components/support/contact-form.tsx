// Collect an accessible Homeish support ticket without exposing Zoho in the browser.
'use client';

import { useState } from 'react';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { HelpCentreLink } from '@/components/help/help-centre-link';
import { SupportScreenshotUpload } from './screenshot-upload';

export type SupportPersonOption = {
  id: string;
  name: string;
  unit: string | null;
};

export function SupportContactForm({
  action,
  appVersion,
  canRaiseFor,
  initialReferenceId = '',
  moduleName = '',
  paused,
  people,
  screen,
  userEmail,
  visibilityLabel,
}: {
  action: ModuleFormAction;
  appVersion: string;
  canRaiseFor: boolean;
  initialReferenceId?: string;
  moduleName?: string;
  paused: boolean;
  people: readonly SupportPersonOption[];
  screen: string;
  userEmail: string;
  visibilityLabel: string;
}) {
  const [forUserId, setForUserId] = useState('');
  const [forGuard, setForGuard] = useState(false);

  return (
    <ModuleActionForm
      action={action}
      idempotent
      input={(form, requestId) => ({
        category: String(form.get('category') ?? ''),
        subject: String(form.get('subject') ?? ''),
        description: String(form.get('description') ?? ''),
        context: {
          screen: String(form.get('screen') ?? ''),
          module: String(form.get('module') ?? ''),
          appVersion: String(form.get('appVersion') ?? ''),
          browser:
            navigator.userAgent || String(form.get('browserFallback') ?? ''),
          referenceId: String(form.get('referenceId') ?? '') || null,
        },
        filePaths: JSON.parse(String(form.get('filePaths') ?? '[]')),
        forUserId: String(form.get('forUserId') ?? '') || null,
        forGuard: form.get('forGuard') === 'on',
        clientRequestId: requestId,
      })}
      refresh
      submitDisabled={paused}
      submitLabel="Send support ticket"
    >
      <input name="screen" type="hidden" value={screen} />
      <input name="module" type="hidden" value={moduleName} />
      <input name="appVersion" type="hidden" value={appVersion} />
      <p className="text-body text-ink-muted">
        For step-by-step articles, visit the{' '}
        <HelpCentreLink className="text-brand underline underline-offset-4">
          Help Centre
        </HelpCentreLink>
        .
      </p>
      {canRaiseFor ? (
        <div className="grid gap-space-3">
          <SelectInput
            id="support-for-user"
            label="Raise for"
            name="forUserId"
            onChange={(event) => {
              setForUserId(event.target.value);
              if (event.target.value) setForGuard(false);
            }}
            options={[
              { value: '', label: 'Myself' },
              ...people.map((person) => ({
                value: person.id,
                label: person.unit
                  ? `${person.name} · ${person.unit}`
                  : person.name,
              })),
            ]}
            value={forUserId}
          />
          <label className="flex min-h-12 items-center gap-space-2">
            <input
              checked={forGuard}
              disabled={Boolean(forUserId)}
              name="forGuard"
              onChange={(event) => setForGuard(event.target.checked)}
              type="checkbox"
            />
            Raised for a guard
          </label>
          <p className="text-caption text-ink-muted">
            Do not include a guard name or identifying photo unless it is needed
            to solve the problem.
          </p>
        </div>
      ) : null}
      <SelectInput
        id="support-category"
        label="Category"
        name="category"
        options={[
          {
            value: 'bug',
            label: 'Something is not working',
          },
          { value: 'how_to', label: 'How do I…?' },
          { value: 'access', label: 'Account or access' },
          { value: 'suggestion', label: 'Suggestion' },
          { value: 'other', label: 'Other' },
        ]}
        defaultValue=""
        required
      />
      <TextInput
        id="support-subject"
        label="Subject"
        maxLength={120}
        name="subject"
        required
      />
      <label
        className="grid min-w-0 gap-space-1 text-body-strong"
        htmlFor="support-description"
      >
        Describe the problem or question
        <textarea
          className="min-h-36 rounded-md border border-rule-strong bg-surface p-space-3 text-body"
          id="support-description"
          maxLength={4000}
          name="description"
          required
        />
      </label>
      <SupportScreenshotUpload />
      <details className="rounded-md border border-rule bg-surface-sunken p-space-4">
        <summary className="min-h-12 cursor-pointer content-center text-body-strong">
          Details we&apos;ll send
        </summary>
        <dl className="mt-space-3 grid gap-space-2 text-caption">
          <div>
            <dt className="font-semibold">Screen</dt>
            <dd>{screen}</dd>
          </div>
          <div>
            <dt className="font-semibold">Module</dt>
            <dd>{moduleName || 'Core'}</dd>
          </div>
          <div>
            <dt className="font-semibold">App version</dt>
            <dd>{appVersion}</dd>
          </div>
          <div>
            <dt className="font-semibold">Reference ID</dt>
            <dd>{initialReferenceId || 'None'}</dd>
          </div>
        </dl>
        <input name="referenceId" type="hidden" value={initialReferenceId} />
      </details>
      <p className="text-caption text-ink-muted">
        Who can see this ticket: {visibilityLabel}
      </p>
      <p className="text-caption text-ink-muted">
        Replies come to {userEmail}.
      </p>
      {paused ? (
        <p className="text-body-strong text-warning" role="alert">
          Support tickets are paused. Please try again later.
        </p>
      ) : null}
    </ModuleActionForm>
  );
}
