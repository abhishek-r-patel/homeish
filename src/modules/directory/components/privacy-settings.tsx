// Control resident vehicle browsing without changing exact guard lookup.
'use client';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { useUiTranslator } from '@/components/ui/language';
import { directoryVehicleSettingSchema } from '../schemas/validation';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { directoryOccupancyInputSchema } from '../schemas/validation';

export function DirectoryVehiclePrivacySetting({
  setting,
  action,
}: {
  setting: { listVerifiedVehicles: boolean; version: number };
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <Card
      title={t('Verified Vehicle Listing')}
      description={t(
        'Off still permits an authorised exact registration lookup but hides the vehicle list.',
      )}
    >
      <ModuleActionForm
        action={action}
        submitLabel={t('Save Vehicle Listing Setting')}
        input={(form) =>
          directoryVehicleSettingSchema.parse({
            listVerifiedVehicles: form.get('listVerifiedVehicles') === 'on',
            version: setting.version,
          })
        }
      >
        <label className="flex min-h-12 items-center gap-space-2">
          <input
            type="checkbox"
            name="listVerifiedVehicles"
            defaultChecked={setting.listVerifiedVehicles}
          />
          {t('Show verified vehicles under flats by default')}
        </label>
      </ModuleActionForm>
    </Card>
  );
}

export function DirectoryOccupancyControls({
  unitId,
  occupancy,
  action,
}: {
  unitId: string;
  occupancy: {
    state: 'vacant' | 'occupied' | 'not_verified' | null;
    expiresOn: string | null;
    version: number;
  };
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <Card
      title={t('Directory Occupancy Evidence')}
      description={t(
        'A dated label does not prove title, tenancy, access or vacancy. Contradictory Core occupancy overrides this label.',
      )}
    >
      <p className="text-caption text-ink-muted">
        {t(occupancy.state ?? 'Unconfirmed')}
        {occupancy.expiresOn ? ` · ${occupancy.expiresOn}` : ''}
      </p>
      <ModuleActionForm
        action={action}
        submitLabel={t('Save Directory Occupancy')}
        input={(form) =>
          directoryOccupancyInputSchema.parse({
            unitId,
            state: form.get('state'),
            evidenceReference:
              String(form.get('evidenceReference') ?? '') || null,
            expectedVersion: occupancy.version,
          })
        }
      >
        <SelectInput
          id={`directory-occupancy-${unitId}`}
          name="state"
          label={t('Directory occupancy label')}
          options={[
            { value: 'vacant', label: t('Vacant') },
            { value: 'occupied', label: t('Occupied') },
            { value: 'not_verified', label: t('Not verified') },
          ]}
          required
        />
        <TextInput
          id={`directory-occupancy-evidence-${unitId}`}
          name="evidenceReference"
          label={t('Dated evidence reference')}
        />
      </ModuleActionForm>
    </Card>
  );
}
