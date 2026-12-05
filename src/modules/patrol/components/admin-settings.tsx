// Render the Guard Patrol photo-retention setting.
'use client';

import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  PATROL_PHOTO_RETENTION_MAX_DAYS,
  PATROL_PHOTO_RETENTION_MIN_DAYS,
  patrolSettingsInputSchema,
  type PatrolAdminWorkspace,
} from '@/modules/patrol/schemas/validation';
import { useId } from 'react';
import type { PatrolActions } from './shared';

export function PatrolPhotoRetention({
  workspace,
  actions,
  canManage,
}: {
  workspace: PatrolAdminWorkspace & { can_edit_settings?: boolean };
  actions: PatrolActions;
  canManage: boolean;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  return (
    <Card
      title={t('Photo retention')}
      description={t(
        'Incident photos are deleted automatically after this many days.',
      )}
    >
      {canManage && workspace.can_edit_settings !== false ? (
        <ModuleActionForm
          action={actions.saveSettings}
          submitLabel={t('Save retention')}
          successFeedback="toast"
          input={(form) =>
            patrolSettingsInputSchema.parse({
              photoRetentionDays: Number(form.get('photoRetentionDays')),
            })
          }
        >
          <TextInput
            id={`${id}-retention`}
            name="photoRetentionDays"
            type="number"
            inputMode="numeric"
            label={t('Keep photos for (days)')}
            helpText={t('{min} to {max} days.', {
              min: number(PATROL_PHOTO_RETENTION_MIN_DAYS),
              max: number(PATROL_PHOTO_RETENTION_MAX_DAYS),
            })}
            min={PATROL_PHOTO_RETENTION_MIN_DAYS}
            max={PATROL_PHOTO_RETENTION_MAX_DAYS}
            required
            defaultValue={workspace.settings.photo_retention_days}
          />
        </ModuleActionForm>
      ) : (
        <p className="text-body">
          {t('Photos are kept for {count} days.', {
            count: number(workspace.settings.photo_retention_days),
          })}
        </p>
      )}
    </Card>
  );
}
