// Render Community administrator group lists and muted-resident panels.
'use client';

import { Button } from '@/components/ui/button';
import { StatusChip } from '@/components/ui/data-display';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { communityGroupArchiveInputSchema } from '@/modules/community/schemas/input-validation';
import {
  type CommunityAdminGroups,
  type CommunityAdminMutes,
  type CommunityMemberOption,
} from '@/modules/community/schemas/read-validation';
import { COMMUNITY_SEARCH_MAX } from '@/modules/community/schemas/validation-common';
import { useId } from 'react';
import type { CommunityAdminActions } from './admin';
import { CommunityMuteForm, GroupForm, UnmuteForm } from './admin-forms';
import { authorLine, formatCommunityDateTime, muteEndsText } from './shared';

export function CommunityAdminGroupList({
  groups,
  actions,
}: {
  groups: CommunityAdminGroups;
  actions: CommunityAdminActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  return (
    <ul className="grid gap-space-3">
      {groups.items.map((group) => (
        <li key={group.id}>
          <Card title={group.name} description={group.description ?? undefined}>
            <div className="grid min-w-0 gap-space-3">
              <div className="flex flex-wrap items-center gap-space-2">
                <StatusChip status={`community_group.${group.status}`} />
                <span className="text-caption text-ink-muted">
                  {t(
                    group.memberCount === 1
                      ? '{count} member'
                      : '{count} members',
                    { count: number(group.memberCount) },
                  )}{' '}
                  ·{' '}
                  {t(group.postCount === 1 ? '{count} post' : '{count} posts', {
                    count: number(group.postCount),
                  })}
                </span>
              </div>
              <details className="min-w-0 rounded-md border border-rule p-space-3">
                <summary className="min-h-12 cursor-pointer content-center text-body-strong focus-visible:outline-2 focus-visible:outline-focus">
                  {t('Rename {name}', { name: group.name })}
                </summary>
                <div className="mt-space-3">
                  <GroupForm group={group} action={actions.saveGroup} />
                </div>
              </details>
              <ModuleActionForm
                action={actions.archiveGroup}
                submitLabel={t(
                  group.status === 'active'
                    ? 'Archive {name}'
                    : 'Bring back {name}',
                  { name: group.name },
                )}
                confirmMessage={
                  group.status === 'active'
                    ? t('Archive {name}? Residents will no longer see it.', {
                        name: group.name,
                      })
                    : undefined
                }
                input={() =>
                  communityGroupArchiveInputSchema.parse({
                    groupId: group.id,
                    expectedVersion: group.version,
                    archived: group.status === 'active',
                  })
                }
              >
                {null}
              </ModuleActionForm>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

export function CommunityMutedResidentList({
  mutes,
  actions,
}: {
  mutes: CommunityAdminMutes;
  actions: CommunityAdminActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <ul className="grid gap-space-3">
      {mutes.items.map((mute) => (
        <li key={mute.membershipId}>
          <Card title={authorLine(mute.name, mute.unitLabel, locale)}>
            <div className="grid min-w-0 gap-space-3">
              <p className="text-body break-words">
                {t('Muted {until}. Reason: {reason}', {
                  until: muteEndsText(
                    {
                      mutedUntil: mute.mutedUntil,
                      untilLifted: mute.duration === 'until_lifted',
                      reason: mute.reason,
                    },
                    locale,
                  ),
                  reason: mute.reason,
                })}
              </p>
              <p className="text-caption text-ink-muted">
                {t('Since {date} IST', {
                  date: formatCommunityDateTime(mute.createdAt, locale),
                })}
              </p>
              <UnmuteForm
                membershipId={mute.membershipId}
                name={mute.name}
                action={actions.unmute}
              />
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

export function CommunityMemberMuteSearch({
  members,
  search,
  actions,
  basePath,
}: {
  members: readonly CommunityMemberOption[] | null;
  search: string | null;
  actions: CommunityAdminActions;
  basePath: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  return (
    <div className="grid min-w-0 gap-space-4">
      <form
        action={basePath}
        method="get"
        role="search"
        className="grid min-w-0 gap-space-3 medium:grid-cols-[1fr_auto] medium:items-end"
      >
        <TextInput
          id={`${id}-search`}
          name="q"
          type="search"
          label={t('Resident name or flat')}
          defaultValue={search ?? ''}
          maxLength={COMMUNITY_SEARCH_MAX}
          autoComplete="off"
        />
        <Button type="submit" variant="secondary">
          {t('Search')}
        </Button>
      </form>
      {members === null ? null : members.length === 0 ? (
        <p className="text-body text-ink-muted">
          {t('No residents match that search.')}
        </p>
      ) : (
        <ul className="grid gap-space-3">
          {members.map((member) => (
            <li key={member.membershipId}>
              <details className="min-w-0 rounded-md border border-rule p-space-3">
                <summary className="min-h-12 cursor-pointer content-center text-body-strong break-words focus-visible:outline-2 focus-visible:outline-focus">
                  {authorLine(member.name, member.unitLabel, locale)}
                </summary>
                <div className="mt-space-3">
                  <CommunityMuteForm
                    membershipId={member.membershipId}
                    name={member.name}
                    action={actions.mute}
                  />
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
