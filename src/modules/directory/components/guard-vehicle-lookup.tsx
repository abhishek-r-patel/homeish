// Return only verified vehicle type and unit for a guard's plate lookup.
'use client';

import { useState, useTransition } from 'react';
import { lookupDirectoryVehicleAction } from '../../../app/directory/actions';
import { Button } from '../../../components/ui/button';
import { ErrorPanel } from '../../../components/ui/feedback';
import { useUiTranslator } from '../../../components/ui/language';
import { Card } from '../../../components/ui/record-display';
import { TextInput } from '../../../components/ui/text-input';
import type { ServerActionResult } from '../../../core/actions/server-action';
import type { DirectoryGuardVehicle } from '../schemas/validation';
import { DIRECTORY_LABELS } from './labels';

export function GuardVehicleLookup({
  action = lookupDirectoryVehicleAction,
}: {
  action?: typeof lookupDirectoryVehicleAction;
}) {
  const { locale, translate: t, translateFeedback } = useUiTranslator();
  const [result, setResult] = useState<ServerActionResult<
    DirectoryGuardVehicle[]
  > | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Vehicle Lookup')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Search a registration number to confirm its registered vehicle type and unit. Only verified active vehicles are shown.',
          )}
        </p>
      </header>
      <Card title={t('Find a Registered Vehicle')}>
        <form
          className="grid gap-space-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (pending) return;
            const formData = new FormData(event.currentTarget);
            setResult(null);
            startTransition(async () => {
              setResult(await action(formData));
            });
          }}
        >
          <TextInput
            disabled={pending}
            onChange={() => setResult(null)}
            autoComplete="off"
            autoCapitalize="characters"
            id="vehicle-registration-lookup"
            label={t('Vehicle Registration Number')}
            maxLength={32}
            name="registrationNumber"
            placeholder={t('For example, MH 01 AB 1234')}
            required
          />
          <Button disabled={pending} loading={pending} type="submit">
            {t('Look up Vehicle')}
          </Button>
        </form>
        {result && !result.ok ? (
          <ErrorPanel
            message={translateFeedback(result.message)}
            referenceId={result.referenceId}
            title={t('Vehicle Lookup Failed')}
          />
        ) : null}
        {result?.ok && !result.data ? (
          <ErrorPanel
            message={t('The vehicle lookup returned an invalid response.')}
            title={t('Vehicle Lookup Failed')}
          />
        ) : null}
        {result?.ok && result.data?.length ? (
          <ul className="grid gap-space-3" role="status">
            {result.data.map((vehicle, index) => (
              <li
                className="rounded-md border border-success bg-success-tint p-space-4"
                key={`${vehicle.unit_number}-${vehicle.vehicle_type}-${index}`}
              >
                <p className="text-body-strong">
                  {t('Verified vehicle found')}
                </p>
                <p className="text-caption">
                  {t('{type} · Unit {unit}', {
                    type:
                      locale === 'hi'
                        ? t(
                            DIRECTORY_LABELS[vehicle.vehicle_type] ??
                              vehicle.vehicle_type,
                          )
                        : vehicle.vehicle_type,
                    unit: vehicle.unit_number,
                  })}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
        {result?.ok && result.data?.length === 0 ? (
          <p
            aria-live="polite"
            className="text-body text-ink-muted"
            role="status"
          >
            {t('No verified active vehicle matched that registration.')}
          </p>
        ) : null}
      </Card>
    </section>
  );
}
