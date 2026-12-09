// Accessible forms and confirmations for the developer console.
'use client';

import { createFirstAdminAction } from '@/app/developer/account-actions';
import { setDeveloperCommitteeHistoryAction } from '@/app/developer/onboarding-actions';
import {
  createSocietyAction,
  setSocietyStatusAction,
  updateSocietyAction,
} from '@/app/developer/society-actions';
import { Button } from '@/components/ui/button';
import { StatusOption } from '@/components/ui/data-display';
import { ConfirmDialog } from '@/components/ui/dialog';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import type { Database } from '@/core/db/database.types';
import { type DeveloperActionResult } from '@/core/developer/schemas';
import {
  societyStatusSchema,
  type DeveloperSocietyStatus,
} from '@/core/developer/status';
import { parsePlanKey, PLAN_KEYS, PLAN_NAMES } from '@/core/modules/plans';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState, useTransition } from 'react';
import { SocietyLogoUpload } from './society-logo-upload';

import { ActionMessage } from './console-shared';

type SocietyRow = Omit<
  Database['public']['Tables']['societies']['Row'],
  'is_demo' | 'join_code' | 'slug' | 'support_ticket_visibility'
>;

const PLAN_OPTIONS = [
  { label: 'Not Set', value: '' },
  ...PLAN_KEYS.map((planKey) => ({
    label: PLAN_NAMES[planKey],
    value: planKey,
  })),
];

const societyStatusDescriptions: Readonly<
  Record<DeveloperSocietyStatus, string>
> = {
  trial: 'Trial access is available.',
  active: 'The society is active.',
  suspended:
    'Members can read existing information, but they cannot make changes.',
  archived: 'The society becomes unavailable. Its data is kept.',
};

export function CommitteeHistoryControl({
  action = setDeveloperCommitteeHistoryAction,
  enabled,
  societyId,
}: {
  action?: (formData: FormData) => Promise<DeveloperActionResult>;
  enabled: boolean;
  societyId: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await action(new FormData(event.currentTarget));
      setState(result);
      if (result.ok) router.refresh();
    });
  }

  return (
    <form className="grid gap-space-3" onSubmit={submit}>
      <input name="societyId" type="hidden" value={societyId} />
      <ActionMessage state={state} />
      <label className="flex min-h-12 items-center gap-space-3">
        <input
          defaultChecked={enabled}
          name="enabled"
          type="checkbox"
          value="true"
        />
        <span>Committee Can See Change History</span>
      </label>
      <p className="text-caption text-ink-muted">
        Current state: {enabled ? 'On' : 'Off'}. Admin access stays on.
      </p>
      <Button disabled={pending} loading={pending} type="submit">
        Save History Access
      </Button>
    </form>
  );
}

export function SocietyForm({
  initial,
  successHref,
}: {
  initial?: SocietyRow;
  successHref?: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const isEditing = initial !== undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploadingLogo) return;
    const formData = new FormData(event.currentTarget);
    setState(null);
    startTransition(async () => {
      const result = isEditing
        ? await updateSocietyAction(formData)
        : await createSocietyAction(formData);
      setState(result);
      if (result.ok) {
        if (successHref) router.push(successHref);
        else router.refresh();
      }
    });
  }

  return (
    <form className="grid gap-space-5" onSubmit={submit}>
      {initial ? (
        <input name="societyId" type="hidden" value={initial.id} />
      ) : null}
      <ActionMessage state={state} />
      {initial ? (
        <SocietyLogoUpload
          initialPath={initial.logo_path}
          onUploadingChange={setUploadingLogo}
          societyId={initial.id}
        />
      ) : null}
      <TextInput
        autoComplete="organization"
        defaultValue={initial?.name ?? ''}
        id="society-name"
        label="Society Name"
        maxLength={120}
        minLength={2}
        name="name"
        required
      />
      <TextInput
        autoComplete="street-address"
        defaultValue={initial?.address ?? ''}
        id="society-address"
        label="Address"
        maxLength={120}
        name="address"
      />
      <TextInput
        autoComplete="address-level2"
        defaultValue={initial?.city ?? ''}
        id="society-city"
        label="City"
        maxLength={120}
        name="city"
      />
      <TextInput
        autoComplete="email"
        defaultValue={initial?.contact_email ?? ''}
        id="society-contact-email"
        label="Contact Email"
        maxLength={254}
        name="contactEmail"
        type="email"
      />
      <TextInput
        autoComplete="tel"
        defaultValue={initial?.contact_phone ?? ''}
        id="society-contact-phone"
        label="Contact Phone"
        maxLength={16}
        name="contactPhone"
        pattern="^\+?[0-9]{10,15}$"
        type="tel"
      />
      <p className="text-body">Time zone: India Standard Time (IST)</p>
      <TextInput
        defaultValue={initial?.currency ?? 'INR'}
        id="society-currency"
        label="Currency Code"
        maxLength={3}
        minLength={3}
        name="currency"
        pattern="[A-Z]{3}"
        required
      />
      <TextInput
        defaultValue={initial?.unit_label ?? 'Unit'}
        id="society-unit-label"
        label="Unit Label"
        helpText="Use 1–24 letters or spaces, for example Flat."
        maxLength={24}
        name="unitLabel"
        pattern="[\p{L} ]+"
        required
      />
      <SelectInput
        // Unknown older free-text values fall back to Not set (owner, 2026-12-09).
        defaultValue={parsePlanKey(initial?.plan) ?? ''}
        helpText="Modules outside the plan are add-ons. Choosing a plan does not switch modules on or off."
        id="society-plan"
        label="Plan"
        name="plan"
        options={PLAN_OPTIONS}
      />
      <div className="flex flex-col gap-space-2 medium:flex-row">
        <Button
          disabled={pending || uploadingLogo}
          loading={pending || uploadingLogo}
          type="submit"
        >
          {isEditing ? 'Save Society' : 'Create Society'}
        </Button>
        {isEditing ? (
          <Button
            disabled={pending}
            onClick={() => router.back()}
            variant="secondary"
          >
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function SocietyStatusControl({
  societyId,
  currentStatus,
}: {
  societyId: string;
  currentStatus: DeveloperSocietyStatus;
}) {
  const router = useRouter();
  const [nextStatus, setNextStatus] = useState(currentStatus);
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirm() {
    const formData = new FormData();
    formData.set('societyId', societyId);
    formData.set('status', nextStatus);
    startTransition(async () => {
      const result = await setSocietyStatusAction(formData);
      setState(result);
      if (result.ok) {
        setOpen(false);
        router.refresh();
      }
    });
  }

  return (
    <div className="grid gap-space-3">
      {state ? <ActionMessage state={state} /> : null}
      <div className="flex flex-wrap items-end gap-space-3">
        <label
          className="grid gap-space-1 text-body-strong"
          htmlFor="society-status"
        >
          Status
          <select
            className="min-h-12 min-w-48 rounded-md border border-rule-strong bg-surface px-space-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-focus"
            id="society-status"
            onChange={(event) => {
              const status = societyStatusSchema.safeParse(
                event.currentTarget.value,
              );
              if (status.success) setNextStatus(status.data);
            }}
            value={nextStatus}
          >
            {(['trial', 'active', 'suspended', 'archived'] as const).map(
              (status) => (
                <StatusOption
                  key={status}
                  status={`society.${status}`}
                  value={status}
                />
              ),
            )}
          </select>
        </label>
        <Button
          disabled={pending || nextStatus === currentStatus}
          onClick={() => setOpen(true)}
          variant={
            nextStatus === 'suspended' || nextStatus === 'archived'
              ? 'destructive'
              : 'secondary'
          }
        >
          Review Status Change
        </Button>
      </div>
      <ConfirmDialog
        actionLabel={`Set ${nextStatus}`}
        description={societyStatusDescriptions[nextStatus]}
        id={`society-status-${societyId}`}
        loading={pending}
        onConfirm={confirm}
        onOpenChange={setOpen}
        open={open}
        title={`Change society status to ${nextStatus}?`}
        variant={
          nextStatus === 'suspended' || nextStatus === 'archived'
            ? 'destructive'
            : 'primary'
        }
      />
    </div>
  );
}

export function FirstAdminForm({ societyId }: { societyId: string }) {
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    formData.set('societyId', societyId);
    setState(null);
    startTransition(async () => {
      const result = await createFirstAdminAction(formData);
      setState(result);
      if (result.ok) form.reset();
    });
  }

  return (
    <form className="grid gap-space-4" onSubmit={submit}>
      <p className="text-caption text-ink-muted">
        The admin will receive an invitation record. They can request a sign-in
        code with this email address.
      </p>
      <TextInput
        autoComplete="email"
        id={`first-admin-email-${societyId}`}
        label="First Admin Email"
        maxLength={254}
        name="email"
        required
        type="email"
      />
      {state ? <ActionMessage state={state} /> : null}
      <Button disabled={pending} loading={pending} type="submit">
        Create First Admin Invitation
      </Button>
    </form>
  );
}
