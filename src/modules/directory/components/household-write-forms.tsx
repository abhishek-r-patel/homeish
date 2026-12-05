// Edit household directory vehicles and contacts without exposing privacy controls.
'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import * as defaultActions from '../../../app/directory/actions';
import type { ServerActionResult } from '../../../core/actions/server-action';
import type {
  DirectoryEmergencyContact,
  DirectoryHousehold,
  DirectoryVehicle,
} from '../schemas/validation';
import { Button } from '../../../components/ui/button';
import { SelectInput } from '../../../components/ui/select-input';
import { TextInput } from '../../../components/ui/text-input';
import { useUiTranslator } from '../../../components/ui/language';

type Mutation = (formData: FormData) => Promise<ServerActionResult<unknown>>;

export function useMutation(action: Mutation, resetOnSuccess = false) {
  const router = useRouter();
  const [result, setResult] = useState<ServerActionResult<unknown> | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const request = useRef<{ fingerprint: string; id: string } | null>(null);

  function submit(
    event: FormEvent<HTMLFormElement>,
    options: {
      requestId?: boolean;
      transform?: (formData: FormData) => void;
    } = {},
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    options.transform?.(formData);
    if (options.requestId) {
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
        if (resetOnSuccess) form.reset();
        router.refresh();
      }
    });
  }

  return { pending, result, submit };
}

export function ActionMessage({
  result,
}: {
  result: ServerActionResult<unknown> | null;
}) {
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

function householdOptions(households: readonly DirectoryHousehold[]) {
  return households.map((household) => ({
    label: household.unit_number,
    value: `${household.unit_id}|${household.membership_id}`,
  }));
}

function populateTarget(formData: FormData) {
  const target = String(formData.get('target') ?? '');
  const [unitId, membershipId] = target.split('|');
  formData.delete('target');
  formData.set('unitId', unitId ?? '');
  formData.set('membershipId', membershipId ?? '');
  return formData;
}

export function VehicleForm({
  action = defaultActions.saveDirectoryVehicleAction,
  households,
  vehicle,
}: {
  action?: Mutation;
  households: readonly DirectoryHousehold[];
  vehicle?: DirectoryVehicle;
}) {
  const { translate: t } = useUiTranslator();
  const { pending, result, submit } = useMutation(action, !vehicle);
  const options = householdOptions(households);
  return (
    <form
      className="grid gap-space-3 rounded-md border border-rule p-space-4"
      onSubmit={(event) => {
        submit(event, {
          requestId: true,
          transform: (formData) => {
            if (!vehicle) populateTarget(formData);
          },
        });
      }}
    >
      {vehicle ? (
        <>
          <input name="vehicleId" type="hidden" value={vehicle.id} />
          <input name="unitId" type="hidden" value={vehicle.unit_id} />
          <input
            name="membershipId"
            type="hidden"
            value={vehicle.membership_id}
          />
        </>
      ) : (
        <SelectInput
          id="vehicle-target"
          label={t('Household Unit')}
          name="target"
          options={options}
          placeholder={t('Choose a unit')}
          required
        />
      )}
      <SelectInput
        defaultValue={vehicle?.vehicle_type ?? 'car'}
        id={`vehicle-type-${vehicle?.id ?? 'new'}`}
        label={t('Vehicle Type')}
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
        id={`vehicle-registration-${vehicle?.id ?? 'new'}`}
        label={t('Registration Number')}
        maxLength={32}
        name="registrationNumber"
        required
      />
      <TextInput
        defaultValue={vehicle?.tag_number ?? ''}
        id={`vehicle-tag-${vehicle?.id ?? 'new'}`}
        label={t('Parking Tag (Optional)')}
        maxLength={40}
        name="tagNumber"
      />
      <Button disabled={pending} loading={pending} type="submit">
        {t(vehicle ? 'Save Vehicle' : 'Add Vehicle')}
      </Button>
      <ActionMessage result={result} />
    </form>
  );
}

export function ContactForm({
  action = defaultActions.saveDirectoryEmergencyContactAction,
  household,
  contact,
}: {
  action?: Mutation;
  household: DirectoryHousehold;
  contact?: DirectoryEmergencyContact;
}) {
  const { translate: t } = useUiTranslator();
  const { pending, result, submit } = useMutation(action, !contact);
  return (
    <form
      className="grid gap-space-3 rounded-md border border-rule p-space-4"
      onSubmit={(event) => {
        submit(event, {
          requestId: true,
          transform: (formData) => {
            formData.set('unitId', household.unit_id);
            formData.set('membershipId', household.membership_id);
            formData.set('contactId', contact?.id ?? '');
          },
        });
      }}
    >
      <TextInput
        defaultValue={contact?.full_name}
        id={`contact-name-${contact?.id ?? household.unit_id}`}
        label={t('Contact Name')}
        maxLength={120}
        name="fullName"
        required
      />
      <TextInput
        defaultValue={contact?.relationship}
        id={`contact-relationship-${contact?.id ?? household.unit_id}`}
        label={t('Relationship')}
        maxLength={80}
        name="relationship"
        required
      />
      <TextInput
        autoComplete="tel"
        defaultValue={contact?.phone}
        id={`contact-phone-${contact?.id ?? household.unit_id}`}
        label={t('Phone Number')}
        name="phone"
        required
        type="tel"
      />
      <Button disabled={pending} loading={pending} type="submit">
        {t(contact ? 'Save Contact' : 'Add Emergency Contact')}
      </Button>
      <ActionMessage result={result} />
    </form>
  );
}

export function DeactivateVehicleForm({
  action,
  vehicleId,
}: {
  action: Mutation;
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
        {t('Deactivate Vehicle')}
      </Button>
      <ActionMessage result={result} />
    </form>
  );
}

export function DeactivateContactForm({
  action,
  contactId,
}: {
  action: Mutation;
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
        {t('Deactivate Contact')}
      </Button>
      <ActionMessage result={result} />
    </form>
  );
}
