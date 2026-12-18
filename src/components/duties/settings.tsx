// Configure P69 availability, workweek and shared proof viewing.
'use client';
import { useState } from 'react';
import { saveDutySettingsAction } from '@/app/duties/actions';
import { Button } from '@/components/ui/button';
import { SwitchInput } from '@/components/ui/choice-controls';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { useUiTranslator } from '@/components/ui/language';
import { dutySettingsInputSchema } from '@/core/duties/schemas';

const DAYS = [
  ['1', 'Monday'],
  ['2', 'Tuesday'],
  ['3', 'Wednesday'],
  ['4', 'Thursday'],
  ['5', 'Friday'],
  ['6', 'Saturday'],
  ['7', 'Sunday'],
] as const;

export function DutySettings({
  settings,
  canManage,
}: {
  settings: {
    enabled: boolean;
    workweek: number[];
    due_time: string;
    shared_proof_view: boolean;
    version: number;
  };
  canManage: boolean;
}) {
  const { translate: t } = useUiTranslator();
  const [enabled, setEnabled] = useState(settings.enabled);
  const [sharedProofView, setSharedProofView] = useState(
    settings.shared_proof_view,
  );
  return (
    <ModuleActionForm
      action={saveDutySettingsAction}
      submitLabel={t('Save Duties Settings')}
      idempotent
      submitDisabled={!canManage}
      input={(form, clientRequestId) =>
        dutySettingsInputSchema.parse({
          enabled,
          workweek: form
            .getAll('workweek')
            .map((value) => Number(String(value))),
          dueTime: String(form.get('dueTime') ?? ''),
          sharedProofView,
          expectedVersion: Number(form.get('expectedVersion')),
          clientRequestId,
        })
      }
    >
      <input name="expectedVersion" type="hidden" value={settings.version} />
      <SwitchInput
        checked={enabled}
        disabled={!canManage}
        id="duties-enabled"
        label={t('Enable Society Operations Calendar')}
        onChange={(event) => setEnabled(event.target.checked)}
      />
      <fieldset className="grid gap-space-2">
        <legend className="text-body font-medium">{t('Working Week')}</legend>
        <div className="flex flex-wrap gap-space-3">
          {DAYS.map(([value, label]) => (
            <label
              className="inline-flex min-h-12 items-center gap-space-2"
              key={value}
            >
              <input
                defaultChecked={settings.workweek.includes(Number(value))}
                disabled={!canManage}
                name="workweek"
                type="checkbox"
                value={value}
              />
              {t(label)}
            </label>
          ))}
        </div>
      </fieldset>
      <SelectInput
        disabled={!canManage}
        id="duties-due-time"
        name="dueTime"
        label={t('Default Due Time')}
        defaultValue={settings.due_time}
        options={[
          { value: '09:00', label: '09:00' },
          { value: '12:00', label: '12:00' },
          { value: '17:00', label: '17:00' },
          { value: '20:00', label: '20:00' },
        ]}
      />
      <SwitchInput
        checked={sharedProofView}
        disabled={!canManage}
        id="duties-shared-proof"
        label={t('Allow a fresh PIN to view a guard’s own proof')}
        onChange={(event) => setSharedProofView(event.target.checked)}
      />
      {!enabled ? (
        <Button disabled type="button" variant="secondary">
          {t('Queues stay hidden while Duties is off')}
        </Button>
      ) : null}
    </ModuleActionForm>
  );
}
