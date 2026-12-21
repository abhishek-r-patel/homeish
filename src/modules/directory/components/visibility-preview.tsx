// Preview exactly what neighbours can see before restoring selected protected fields.
'use client';

import { useState } from 'react';
import { restoreDirectoryVisibilityAction } from '@/app/directory/actions';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import type { DirectoryVisibilityPreview } from '@/modules/directory/schemas/validation';
import { directoryVisibilityRestoreInputSchema } from '@/modules/directory/schemas/validation';

export function DirectoryVisibilityPreview({
  previews,
  action = restoreDirectoryVisibilityAction,
}: {
  previews: readonly DirectoryVisibilityPreview[];
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const [unitId, setUnitId] = useState(previews[0]?.unitId ?? '');
  const preview =
    previews.find((item) => item.unitId === unitId) ?? previews[0];
  if (!preview) return null;
  return (
    <Card
      title={t('Neighbour View Preview')}
      description={t(
        'This shows the current neighbour-facing result for one linked flat. Phone and emergency contact values are never included.',
      )}
    >
      {previews.length > 1 ? (
        <SelectInput
          id="directory-preview-unit"
          label={t('Linked flat')}
          onChange={(event) => setUnitId(event.currentTarget.value)}
          options={previews.map((item) => ({
            value: item.unitId,
            label: item.unitNumber,
          }))}
          value={preview.unitId}
        />
      ) : null}
      {preview.occupancyStale ? (
        <Banner
          title={t('Directory occupancy evidence is stale')}
          tone="warning"
        >
          {t(
            'The preview shows Not verified until a current occupancy decision is recorded.',
          )}
        </Banner>
      ) : null}
      <section className="grid gap-space-3 rounded-md border border-rule p-space-4">
        <div>
          <p className="font-semibold">{preview.unitNumber}</p>
          <p className="text-caption text-ink-muted">
            {t(preview.flat.occupancy_label)}
          </p>
        </div>
        <ul className="grid gap-space-2" aria-label={t('Previewed people')}>
          {preview.flat.people.map((person, index) => (
            <li
              key={`${person.membershipId ?? 'protected'}-${index}`}
              aria-label={person.protected ? t('Hidden') : undefined}
            >
              {person.name ?? t('Resident')} · {t(person.relationship)}
            </li>
          ))}
          {preview.flat.non_resident_owners.map((owner, index) => (
            <li key={`owner-${owner.membershipId ?? 'protected'}-${index}`}>
              {owner.name ?? t('Non-resident owner')} ·{' '}
              {t('Non-resident owner')}
            </li>
          ))}
        </ul>
        <p className="text-body">
          {t('Emergency contacts')}: {t('Not shared')}
        </p>
        <div>
          <p className="font-semibold">{t('Vehicles visible to neighbours')}</p>
          {preview.vehicles.length ? (
            <ul className="grid gap-space-1">
              {preview.vehicles.map((vehicle) => (
                <li key={vehicle.registrationNumber}>
                  {vehicle.registrationNumber} · {t(vehicle.vehicleType)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-caption text-ink-muted">
              {t('No vehicles are listed in this neighbour view.')}
            </p>
          )}
        </div>
      </section>
      {preview.protections.some(({ canRestore }) => canRestore) ? (
        <ModuleActionForm
          action={action}
          idempotent
          submitLabel={t('Restore Selected Fields')}
          input={(form, clientRequestId) =>
            directoryVisibilityRestoreInputSchema.parse({
              unitId: preview.unitId,
              protectionIds: form.getAll('protectionId').map(String),
              previewFingerprint: preview.fingerprint,
              clientRequestId,
            })
          }
        >
          <fieldset className="grid gap-space-2">
            <legend className="font-semibold">
              {t('Choose fields to restore')}
            </legend>
            {preview.protections
              .filter(({ canRestore }) => canRestore)
              .map((protection) => (
                <label
                  className="flex min-h-12 items-center gap-space-2"
                  key={protection.id}
                >
                  <input
                    name="protectionId"
                    type="checkbox"
                    value={protection.id}
                  />
                  {t(protection.scopeKind)} ·{' '}
                  {t('Review due {date}', { date: protection.reviewOn })}
                </label>
              ))}
          </fieldset>
          <p className="text-caption text-ink-muted">
            {t(
              'Other protections stay active. If the preview changed, refresh it before confirming.',
            )}
          </p>
        </ModuleActionForm>
      ) : (
        <p className="text-caption text-ink-muted">
          {t('Restoration becomes available during the annual review window.')}
        </p>
      )}
    </Card>
  );
}
