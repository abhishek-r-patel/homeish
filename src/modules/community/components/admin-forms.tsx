// Capture Community moderation, muting, group and mute-setting decisions.
'use client';
import { CheckboxInput, RadioGroup } from '@/components/ui/choice-controls';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  communityGroupSaveInputSchema,
  communityModerateInputSchema,
  communityMuteInputSchema,
  communityUnmuteInputSchema,
} from '@/modules/community/schemas/input-validation';
import { type CommunityAdminGroup } from '@/modules/community/schemas/read-validation';
import {
  COMMUNITY_GROUP_DESCRIPTION_MAX,
  COMMUNITY_GROUP_NAME_MAX,
  COMMUNITY_MUTE_DURATIONS,
  COMMUNITY_REASON_MAX,
  communitySettingsInputSchema,
  type CommunityModerationAction,
  type CommunityMuteDuration,
  type CommunitySettingsResult,
  type CommunityTargetType,
} from '@/modules/community/schemas/validation-common';
import { COMMUNITY_MUTE_DURATION_LABELS } from '@/modules/community/server/presentation';
import { useId, useState } from 'react';

function text(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}
export function ModerateForm({
  targetType,
  targetId,
  action,
  decision,
  submitLabel,
  confirmMessage,
  confirmVariant,
  reasonLabel,
}: {
  targetType: CommunityTargetType;
  targetId: string;
  action: ModuleFormAction;
  decision: CommunityModerationAction;
  submitLabel: string;
  confirmMessage?: string;
  confirmVariant?: 'primary' | 'destructive';
  reasonLabel?: string;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={submitLabel}
      confirmMessage={confirmMessage}
      confirmVariant={confirmVariant}
      confirmReason={
        reasonLabel
          ? {
              field: 'reason',
              label: reasonLabel,
              maxLength: COMMUNITY_REASON_MAX,
              helpText: t('The author sees this reason.'),
            }
          : undefined
      }
      input={(form) =>
        communityModerateInputSchema.parse({
          targetType,
          targetId,
          action: decision,
          reason: reasonLabel ? text(form, 'reason') : null,
        })
      }
    >
      {null}
    </ModuleActionForm>
  );
}

export function CommunityMuteForm({
  membershipId,
  name,
  action,
}: {
  membershipId: string;
  name: string;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [duration, setDuration] = useState<CommunityMuteDuration>('7d');
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Mute {name}', { name })}
      input={(form) =>
        communityMuteInputSchema.parse({
          membershipId,
          duration,
          reason: text(form, 'reason'),
        })
      }
    >
      <RadioGroup
        id={`${id}-duration`}
        name={`${id}-duration`}
        label={t('How Long?')}
        value={duration}
        onChange={(value) =>
          setDuration(
            (COMMUNITY_MUTE_DURATIONS as readonly string[]).includes(value)
              ? (value as CommunityMuteDuration)
              : '7d',
          )
        }
        options={COMMUNITY_MUTE_DURATIONS.map((value) => ({
          value,
          label: t(COMMUNITY_MUTE_DURATION_LABELS[value]),
        }))}
      />
      <TextAreaInput
        id={`${id}-reason`}
        name="reason"
        label={t('Reason')}
        required
        maxLength={COMMUNITY_REASON_MAX}
        helpText={t(
          'The resident sees this reason. They can still read posts and listings.',
        )}
      />
    </ModuleActionForm>
  );
}

export function UnmuteForm({
  membershipId,
  name,
  action,
}: {
  membershipId: string;
  name: string;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Lift Mute for {name}', { name })}
      input={() => communityUnmuteInputSchema.parse({ membershipId })}
    >
      {null}
    </ModuleActionForm>
  );
}

export function GroupForm({
  group,
  action,
}: {
  group: CommunityAdminGroup | null;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={
        group ? t('Save {name}', { name: group.name }) : t('Create Group')
      }
      input={(form) =>
        communityGroupSaveInputSchema.parse({
          groupId: group?.id ?? null,
          expectedVersion: group?.version ?? null,
          name: text(form, 'name'),
          description: text(form, 'description'),
        })
      }
    >
      <TextInput
        id={`${id}-name`}
        name="name"
        label={t('Group Name')}
        required
        maxLength={COMMUNITY_GROUP_NAME_MAX}
        defaultValue={group?.name ?? ''}
        autoComplete="off"
      />
      <TextAreaInput
        id={`${id}-description`}
        name="description"
        label={t('Description (Optional)')}
        maxLength={COMMUNITY_GROUP_DESCRIPTION_MAX}
        defaultValue={group?.description ?? ''}
      />
    </ModuleActionForm>
  );
}

// Mutes

const MUTED_SETTING_LABELS = [
  {
    key: 'muted_can_edit_pending',
    label: 'Edit Their Posts and Listings Still Waiting for Review',
  },
  { key: 'muted_can_report', label: 'Report Posts, Listings and Replies' },
  { key: 'muted_can_renew', label: 'Renew Their Marketplace Listings' },
] as const;

export function CommunityMuteSettingsCard({
  settings,
  action,
}: {
  settings: CommunitySettingsResult;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <Card
      title={t('What Muted Residents Can Still Do')}
      description={t(
        'Muted residents can always read, delete their own posts and listings, and close listings. They can never post, list or reply. Choose what else they may do.',
      )}
    >
      <ModuleActionForm
        key={settings.updatedAt}
        action={action}
        submitLabel={t('Save Settings')}
        input={(form) =>
          communitySettingsInputSchema.parse({
            settings: Object.fromEntries(
              MUTED_SETTING_LABELS.map(({ key }) => [
                key,
                form.get(key) === 'on',
              ]),
            ),
            expectedUpdatedAt: settings.updatedAt,
          })
        }
      >
        <fieldset className="grid gap-space-1">
          <legend className="sr-only">{t('Allowed while muted')}</legend>
          {MUTED_SETTING_LABELS.map(({ key, label }) => (
            <CheckboxInput
              key={key}
              id={`${id}-${key}`}
              name={key}
              label={t(label)}
              defaultChecked={settings.settings[key]}
            />
          ))}
        </fieldset>
      </ModuleActionForm>
    </Card>
  );
}
