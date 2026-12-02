// Edit and deactivate directory vehicles and emergency contacts with visible results.
'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import type { ServerActionResult } from '@/core/actions/server-action';
import type {
  DirectoryEmergencyContact,
  DirectoryResident,
  DirectoryVehicle,
} from '../schemas/validation';
import { Button } from '@/components/ui/button';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';

type MutationAction = (
  formData: FormData,
) => Promise<ServerActionResult<unknown>>;

function useMutation(action: MutationAction) {
  const router = useRouter();
  const [result, setResult] = useState<ServerActionResult<unknown> | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  function submit(
    event: FormEvent<HTMLFormElement>,
    requestId = false,
    transform?: (data: FormData) => void,
  ) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    transform?.(formData);
    if (requestId) {
      const fingerprint = JSON.stringify([...formData.entries()]);
      if (request.current?.fingerprint !== fingerprint) {
        request.current = { fingerprint, id: crypto.randomUUID() };
      }
      formData.set('clientRequestId', request.current.id);
    }
    startTransition(async () => {
      const nextResult = await action(formData);
      setResult(nextResult);
      if (nextResult.ok) {
        request.current = null;
        router.refresh();
      }
    });
  }
  return { pending, result, submit };
}

function Message({ result }: { result: ServerActionResult<unknown> | null }) {
  const { translate: t, translateFeedback } = useUiTranslator();
  if (!result) return null;
  return (
    <p
      aria-live="polite"
      className={`text-caption ${result.ok ? 'text-success' : 'text-danger'}`}
      role="status"
    >
      {result.message ? translateFeedback(result.message) : null}
      {!result.ok && result.fieldErrors
        ? ` ${Object.values(result.fieldErrors).map(translateFeedback).join(' ')}`
        : ''}
      {!result.ok && result.referenceId
        ? ` ${t('Reference: {reference}', { reference: result.referenceId })}`
        : ''}
    </p>
  );
}

function targetOptions(
  members: readonly DirectoryResident[],
  t: (source: string) => string,
) {
  return members
    .filter((member) => member.unit_id !== null)
    .map((member) => ({
      label: `${member.full_name || t('Resident')} · ${member.unit_number ?? t('Unit')}`,
      value: `${member.unit_id}|${member.membership_id}`,
    }));
}

function populateTarget(data: FormData) {
  const [unitId, membershipId] = String(data.get('target') ?? '').split('|');
  data.delete('target');
  data.set('unitId', unitId ?? '');
  data.set('membershipId', membershipId ?? '');
}

export function AdminVehicleForm({
  action,
  members,
  vehicle,
}: {
  action: MutationAction;
  members: readonly DirectoryResident[];
  vehicle?: DirectoryVehicle;
}) {
  const { translate: t } = useUiTranslator();
  const { pending, result, submit } = useMutation(action);
  return (
    <form
      className="grid gap-space-3 rounded-md border border-rule p-space-4"
      onSubmit={(event) =>
        submit(event, true, (data) => {
          if (vehicle) {
            data.set('vehicleId', vehicle.id);
            data.set('unitId', vehicle.unit_id);
            data.set('membershipId', vehicle.membership_id);
          } else {
            populateTarget(data);
          }
        })
      }
    >
      {vehicle ? null : (
        <SelectInput
          id="admin-vehicle-target"
          label={t('Resident and unit')}
          name="target"
          options={targetOptions(members, t)}
          placeholder={t('Choose an active occupant')}
          required
        />
      )}
      <SelectInput
        defaultValue={vehicle?.vehicle_type ?? 'car'}
        id={`admin-vehicle-type-${vehicle?.id ?? 'new'}`}
        label={t('Vehicle type')}
        name="vehicleType"
        options={[
          { label: t('Car'), value: 'car' },
          { label: t('Two-wheeler'), value: 'two_wheeler' },
          { label: t('Other'), value: 'other' },
        ]}
        required
      />
      <TextInput
        autoComplete="off"
        defaultValue={vehicle?.registration_number}
        id={`admin-vehicle-registration-${vehicle?.id ?? 'new'}`}
        label={t('Registration number')}
        maxLength={32}
        name="registrationNumber"
        required
      />
      <TextInput
        defaultValue={vehicle?.tag_number ?? ''}
        id={`admin-vehicle-tag-${vehicle?.id ?? 'new'}`}
        label={t('Parking tag (optional)')}
        maxLength={40}
        name="tagNumber"
      />
      <Button disabled={pending} loading={pending} type="submit">
        {t(vehicle ? 'Save vehicle' : 'Add vehicle')}
      </Button>
      <Message result={result} />
    </form>
  );
}

export function AdminContactForm({
  action,
  members,
  contact,
}: {
  action: MutationAction;
  members: readonly DirectoryResident[];
  contact?: DirectoryEmergencyContact;
}) {
  const { translate: t } = useUiTranslator();
  const { pending, result, submit } = useMutation(action);
  return (
    <form
      className="grid gap-space-3 rounded-md border border-rule p-space-4"
      onSubmit={(event) =>
        submit(event, true, (data) => {
          if (contact) {
            data.set('unitId', contact.unit_id);
            data.set('membershipId', contact.membership_id);
            data.set('contactId', contact.id);
          } else {
            populateTarget(data);
          }
        })
      }
    >
      {contact ? null : (
        <SelectInput
          id="admin-contact-target"
          label={t('Resident and unit')}
          name="target"
          options={targetOptions(members, t)}
          placeholder={t('Choose an active occupant')}
          required
        />
      )}
      <TextInput
        defaultValue={contact?.full_name}
        id={`admin-contact-name-${contact?.id ?? 'new'}`}
        label={t('Contact name')}
        maxLength={120}
        name="fullName"
        required
      />
      <TextInput
        defaultValue={contact?.relationship}
        id={`admin-contact-relationship-${contact?.id ?? 'new'}`}
        label={t('Relationship')}
        maxLength={80}
        name="relationship"
        required
      />
      <TextInput
        autoComplete="tel"
        defaultValue={contact?.phone}
        id={`admin-contact-phone-${contact?.id ?? 'new'}`}
        label={t('Phone number')}
        name="phone"
        required
        type="tel"
      />
      <Button disabled={pending} loading={pending} type="submit">
        {t(contact ? 'Save contact' : 'Add emergency contact')}
      </Button>
      <Message result={result} />
    </form>
  );
}

export function DeactivateVehicleForm({
  action,
  vehicleId,
}: {
  action: MutationAction;
  vehicleId: string;
}) {
  const { translate: t } = useUiTranslator();
  const { pending, result, submit } = useMutation(action);
  return (
    <form className="grid gap-space-2" onSubmit={(event) => submit(event)}>
      <input name="vehicleId" type="hidden" value={vehicleId} />
      <Button
        disabled={pending}
        loading={pending}
        type="submit"
        variant="destructive"
      >
        {t('Deactivate vehicle')}
      </Button>
      <Message result={result} />
    </form>
  );
}

export function DeactivateContactForm({
  action,
  contactId,
}: {
  action: MutationAction;
  contactId: string;
}) {
  const { translate: t } = useUiTranslator();
  const { pending, result, submit } = useMutation(action);
  return (
    <form className="grid gap-space-2" onSubmit={(event) => submit(event)}>
      <input name="contactId" type="hidden" value={contactId} />
      <Button
        disabled={pending}
        loading={pending}
        type="submit"
        variant="destructive"
      >
        {t('Deactivate contact')}
      </Button>
      <Message result={result} />
    </form>
  );
}
