// Enable Away only after the society administrator confirms current demand.
'use client';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { useUiTranslator } from '@/components/ui/language';
import { awaySettingInputSchema } from '@/core/away/schemas';

export function AwaySettingsControls({
  setting,
  action,
}: {
  setting: { enabled: boolean; version: number };
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <Card
      title={t('Away Mode')}
      description={t(
        'Off by default. An enabled society may temporarily coordinate helpers, visitors and deliveries for one empty flat.',
      )}
    >
      <ModuleActionForm
        action={action}
        submitLabel={t('Save Away Mode Setting')}
        input={(form) =>
          awaySettingInputSchema.parse({
            enabled: form.get('enabled') === 'on',
            expectedVersion: setting.version,
          })
        }
      >
        <label className="flex min-h-12 items-center gap-space-2">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={setting.enabled}
          />
          {t('Enable Away Mode for this society')}
        </label>
      </ModuleActionForm>
    </Card>
  );
}
