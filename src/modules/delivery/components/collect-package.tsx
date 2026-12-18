// Verify one six-digit number and confirm one saved handoff.
'use client';

import {
  confirmDeliveryPickupAction,
  verifyDeliveryPickupAction,
} from '@/app/(guard)/guard/deliveries/actions';
import { Card } from '@/components/ui/record-display';
import { useUiTranslator } from '@/components/ui/language';
import { pickupVerificationSchema } from '@/modules/delivery/schemas/custody';
import { useState, useTransition } from 'react';
import type { DeliveryLocation } from '@/modules/delivery/schemas/custody';

type Unit = { id: string; label: string };

export function CollectPackage({
  locations,
  units,
}: {
  locations: readonly DeliveryLocation[];
  units: readonly Unit[];
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  const [verification, setVerification] = useState<ReturnType<
    typeof pickupVerificationSchema.parse
  > | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const defaultDesk = locations[0];

  function verify(formData: FormData) {
    setResult(null);
    startTransition(async () => {
      const next = await verifyDeliveryPickupAction(formData);
      if (next.ok && next.data) {
        setVerification(pickupVerificationSchema.parse(next.data));
        setResult(next.message ?? null);
      } else {
        const reference =
          !next.ok && 'referenceId' in next ? next.referenceId : undefined;
        setResult(
          next.message
            ? `${next.message}${reference ? ` · ${reference}` : ''}`
            : 'Pickup could not be verified.',
        );
      }
    });
  }

  function confirm(formData: FormData) {
    setResult(null);
    startTransition(async () => {
      const next = await confirmDeliveryPickupAction(formData);
      const reference =
        !next.ok && 'referenceId' in next ? next.referenceId : undefined;
      setResult(
        next.message
          ? `${next.message}${reference ? ` · ${reference}` : ''}`
          : 'Pickup could not be confirmed.',
      );
      if (next.ok) setVerification(null);
    });
  }

  return (
    <Card
      description={t(
        'The package stays at the desk until the saved result says Hand over now.',
      )}
      title={t('Collect')}
    >
      {!verification ? (
        <form action={verify} className="grid gap-space-3 sm:grid-cols-3">
          <label className="grid gap-space-1 text-body-strong">
            {t('Desk')}
            <select
              className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
              defaultValue={defaultDesk?.id}
              name="deskId"
              required
            >
              {locations.map((desk) => (
                <option key={desk.id} value={desk.id}>
                  {desk.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-space-1 text-body-strong">
            {t('Flat')}
            <select
              className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
              name="unitId"
              required
            >
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-space-1 text-body-strong">
            {t('Six-Digit Pickup Number')}
            <input
              autoComplete="off"
              className="min-h-12 rounded-md border border-rule px-space-3 font-mono tracking-widest"
              inputMode="numeric"
              maxLength={6}
              minLength={6}
              name="number"
              pattern="[0-9]{6}"
              required
            />
          </label>
          <button
            className="min-h-14 rounded-md bg-brand px-space-4 font-semibold text-white sm:col-span-3 sm:w-fit"
            disabled={pending}
            type="submit"
          >
            {t('Verify Package')}
          </button>
        </form>
      ) : (
        <form action={confirm} className="grid gap-space-3">
          <input name="handle" type="hidden" value={verification.handle} />
          <input
            name="clientRequestId"
            type="hidden"
            value={crypto.randomUUID()}
          />
          <p className="text-body-strong">
            {t('Physical Reference')}: {verification.reference}
          </p>
          <p className="text-caption text-ink-muted">
            {t('Verify within two minutes of this result.')} ·{' '}
            {new Date(verification.expiresAt).toLocaleTimeString()}
          </p>
          <label className="flex min-h-12 items-center gap-space-2">
            <input name="referenceChecked" required type="checkbox" />
            {t('I checked the physical reference on this package')}
          </label>
          <fieldset className="grid gap-space-2">
            <legend className="font-semibold">{t('Collector')}</legend>
            {verification.members.map((member) => (
              <label
                className="flex min-h-12 items-center gap-space-2"
                key={member.id}
              >
                <input name="collectorId" type="radio" value={member.id} />
                {member.name}
              </label>
            ))}
            {verification.helperActive ? (
              <details>
                <summary className="min-h-12 cursor-pointer font-semibold">
                  {t('Others')}
                </summary>
                <label className="grid gap-space-1 text-body-strong">
                  {t('Helper Name')}
                  <input
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    maxLength={120}
                    name="otherName"
                  />
                </label>
              </details>
            ) : null}
          </fieldset>
          <button
            className="min-h-14 w-fit rounded-md bg-brand px-space-4 font-semibold text-white"
            disabled={pending}
            type="submit"
          >
            {t('Confirm One Handoff')}
          </button>
        </form>
      )}
      {result ? (
        <p aria-live="polite" className="mt-space-3 text-body" role="status">
          {translateFeedback(result)}
        </p>
      ) : null}
    </Card>
  );
}
