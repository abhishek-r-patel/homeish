// Draft a building's first floor, spot and basement shape.
'use client';

import type { Dispatch, SetStateAction } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { useLayoutNames } from '@/modules/structure/components/building-drawing';
import {
  MAX_BASEMENTS,
  MAX_FLOORS,
  MAX_SPACES,
} from '@/modules/structure/server/building-layout-model';

export type BuildingSetup = {
  name: string;
  floors: string;
  basements: string;
  spaces: string;
  ground: 'parking' | 'units' | 'shop';
};

export function BuildingSetupDialog({
  open,
  setOpen,
  setup,
  setSetup,
  onCreate,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  setup: BuildingSetup;
  setSetup: Dispatch<SetStateAction<BuildingSetup>>;
  onCreate: () => void;
}) {
  const { t } = useLayoutNames();
  return (
    <Dialog
      id="designer-add-building"
      open={open}
      onOpenChange={setOpen}
      title={t('Add Building')}
      description={t(
        'Start with a regular shape, then adjust single floors and spots on the drawing.',
      )}
    >
      <div className="grid gap-space-4">
        <TextInput
          id="setup-name"
          label={t('Building Name')}
          maxLength={60}
          value={setup.name}
          onChange={(event) =>
            setSetup({ ...setup, name: event.currentTarget.value })
          }
        />
        <SelectInput
          id="setup-ground"
          label={t('Ground Floor')}
          value={setup.ground}
          options={[
            { value: 'parking', label: t('Parking (Whole Floor)') },
            { value: 'units', label: t('Unit Spots') },
            { value: 'shop', label: t('Shops') },
          ]}
          onChange={(event) =>
            setSetup({
              ...setup,
              ground: event.currentTarget.value as BuildingSetup['ground'],
            })
          }
        />
        <div className="grid gap-space-3 medium:grid-cols-3">
          <TextInput
            id="setup-floors"
            label={t('Floors (0–99)')}
            inputMode="numeric"
            type="number"
            min={0}
            max={MAX_FLOORS}
            value={setup.floors}
            onChange={(event) =>
              setSetup({ ...setup, floors: event.currentTarget.value })
            }
          />
          <TextInput
            id="setup-spaces"
            label={t('Spots per Floor')}
            inputMode="numeric"
            type="number"
            min={1}
            max={MAX_SPACES}
            value={setup.spaces}
            onChange={(event) =>
              setSetup({ ...setup, spaces: event.currentTarget.value })
            }
          />
          <TextInput
            id="setup-basements"
            label={t('Basements (0–5)')}
            inputMode="numeric"
            type="number"
            min={0}
            max={MAX_BASEMENTS}
            value={setup.basements}
            onChange={(event) =>
              setSetup({ ...setup, basements: event.currentTarget.value })
            }
          />
        </div>
        <div className="flex flex-col-reverse gap-space-2 medium:flex-row medium:justify-end">
          <Button variant="secondary" onClick={() => setOpen(false)}>
            {t('Cancel')}
          </Button>
          <Button onClick={onCreate}>{t('Create Draft Layout')}</Button>
        </div>
      </div>
    </Dialog>
  );
}
