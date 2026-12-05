// Accessible forms and confirmations for the developer console.
'use client';

import {
  saveDeveloperOnboardingAction,
  setDeveloperFeatureRequestStatusAction,
  setResidentsJoinedPercentAction,
} from '@/app/developer/onboarding-actions';
import { Button } from '@/components/ui/button';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { type DeveloperActionResult } from '@/core/developer/schemas';
import { MODULE_KEYS } from '@/core/modules';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState, useTransition } from 'react';

import { ActionMessage } from './console-shared';

type OnboardingRecord = Awaited<
  ReturnType<
    typeof import('@/core/developer/workspace-operations').getDeveloperOnboarding
  >
>;

export function DeveloperOnboardingForm({
  societyId,
  record,
}: {
  societyId: string;
  record: OnboardingRecord;
}) {
  const router = useRouter();
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set('societyId', societyId);
    setState(null);
    startTransition(async () => {
      const result = await saveDeveloperOnboardingAction(formData);
      setState(result);
      if (result.ok) router.refresh();
    });
  }

  function savePercent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set('societyId', societyId);
    startTransition(async () => {
      const result = await setResidentsJoinedPercentAction(formData);
      setState(result);
      if (result.ok) router.refresh();
    });
  }

  return (
    <div className="grid gap-space-5">
      <div className="rounded-md border border-rule bg-surface p-space-4">
        <p className="text-body-strong">Admin setup progress</p>
        <p className="text-caption text-ink-muted">
          {record.progress.steps.filter((step) => step.complete).length} of{' '}
          {record.progress.steps.length} complete
        </p>
        <ul className="mt-space-3 grid gap-space-1 text-caption">
          {record.progress.steps.map((step) => (
            <li key={step.key}>
              {step.complete ? 'Complete' : 'Open'} · {step.title}
            </li>
          ))}
        </ul>
      </div>
      <form className="grid gap-space-4" onSubmit={submit}>
        <label className="grid gap-space-1 text-body-strong">
          Stage
          <select
            className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
            defaultValue={record.stage}
            name="stage"
          >
            <option value="agreed">Agreed</option>
            <option value="setting_up">Setting Up</option>
            <option value="live">Live</option>
            <option value="paused">Paused</option>
          </select>
        </label>
        <TextInput
          defaultValue={record.go_live_on ?? ''}
          id={`onboarding-go-live-${societyId}`}
          label="Go-live Date"
          name="goLiveOn"
          type="date"
        />
        <fieldset className="grid gap-space-2">
          <legend className="text-body-strong">Agreed Modules</legend>
          {MODULE_KEYS.filter((key) => key !== 'core').map((key) => (
            <label className="flex min-h-10 items-center gap-space-2" key={key}>
              <input
                defaultChecked={record.agreed_modules.includes(key)}
                name="agreedModule"
                type="checkbox"
                value={key}
              />
              {key}
            </label>
          ))}
        </fieldset>
        <TextInput
          defaultValue={record.contact_name ?? ''}
          id={`onboarding-contact-name-${societyId}`}
          label="Contact Name"
          maxLength={120}
          name="contactName"
        />
        <TextInput
          defaultValue={record.contact_phone ?? ''}
          id={`onboarding-contact-phone-${societyId}`}
          label="Contact Phone"
          maxLength={16}
          name="contactPhone"
        />
        <TextInput
          defaultValue={record.contact_email ?? ''}
          id={`onboarding-contact-email-${societyId}`}
          label="Contact Email"
          maxLength={254}
          name="contactEmail"
          type="email"
        />
        <TextAreaInput
          defaultValue={record.notes ?? ''}
          id={`onboarding-notes-${societyId}`}
          label="Private Notes"
          maxLength={1000}
          name="notes"
          rows={4}
        />
        <Button disabled={pending} loading={pending} type="submit">
          Save Onboarding
        </Button>
      </form>
      <form
        className="flex flex-wrap items-end gap-space-3"
        onSubmit={savePercent}
      >
        <TextInput
          defaultValue={record.progress.residents_joined_percent}
          id={`onboarding-percent-${societyId}`}
          inputMode="numeric"
          label="Residents-joined Target (%)"
          max={100}
          min={1}
          name="percent"
          type="number"
        />
        <Button disabled={pending} type="submit" variant="secondary">
          Save Threshold
        </Button>
      </form>
      {state ? <ActionMessage state={state} /> : null}
    </div>
  );
}

export function DeveloperFeatureRequests({
  requests,
}: {
  requests: Awaited<
    ReturnType<
      typeof import('@/core/developer/workspace-operations').getDeveloperFeatureRequests
    >
  >;
}) {
  const router = useRouter();
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  function save(requestId: string, status: string) {
    const formData = new FormData();
    formData.set('requestId', requestId);
    formData.set('status', status);
    setPendingId(requestId);
    startTransition(async () => {
      const result = await setDeveloperFeatureRequestStatusAction(formData);
      setState(result);
      setPendingId(null);
      if (result.ok) router.refresh();
    });
  }

  if (!requests.length) {
    return <p className="text-body text-ink-muted">No feature requests.</p>;
  }
  return (
    <div className="grid gap-space-3">
      <ul className="grid gap-space-3">
        {requests.map((request) => (
          <li
            className="grid gap-space-2 rounded-md border border-rule p-space-4"
            key={request.id}
          >
            <p className="text-body-strong">
              {request.society_name} · {request.module_key}
            </p>
            {request.note ? (
              <p className="text-body text-ink-muted">{request.note}</p>
            ) : null}
            <p className="text-caption text-ink-muted">
              {request.requested_by} ·{' '}
              {new Date(request.created_at).toLocaleString('en-IN')}
            </p>
            <label className="grid gap-space-1 text-body-strong">
              Status
              <select
                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                disabled={pendingId === request.id}
                onChange={(event) =>
                  save(request.id, event.currentTarget.value)
                }
                value={request.status}
              >
                <option value="new">New</option>
                <option value="agreed">Agreed</option>
                <option value="declined">Declined</option>
              </select>
            </label>
          </li>
        ))}
      </ul>
      {state ? <ActionMessage state={state} /> : null}
    </div>
  );
}
