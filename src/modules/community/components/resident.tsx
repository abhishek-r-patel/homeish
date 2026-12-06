// Render the resident Community home and membership controls.
'use client';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { communityPreferencesInputSchema } from '@/modules/community/schemas/input-validation';
import { type CommunityHome } from '@/modules/community/schemas/read-validation';
import Link from 'next/link';
import { useId, useState } from 'react';
import {
  COMMUNITY_LINK_CLASS,
  COMMUNITY_PRIMARY_LINK_CLASS,
  CommunityPageHeader,
  formatCommunityDateTime,
} from './shared';

import {
  GroupMembershipForm,
  MuteBanner,
  type CommunityResidentActions,
} from './resident-common';
function AlertsForm({
  enabled,
  action,
}: {
  enabled: boolean;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [checked, setChecked] = useState(enabled);
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Save Alert Setting')}
      successFeedback="toast"
      input={() =>
        communityPreferencesInputSchema.parse({ newListingAlerts: checked })
      }
    >
      <CheckboxInput
        id={`${id}-alerts`}
        label={t('Tell Me When a New Marketplace Listing Is Approved')}
        checked={checked}
        onChange={(event) => setChecked(event.currentTarget.checked)}
      />
    </ModuleActionForm>
  );
}

export function CommunityHomeView({
  home,
  actions,
}: {
  home: CommunityHome;
  actions: CommunityResidentActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <section className="grid min-w-0 gap-space-5">
      <CommunityPageHeader
        title={t('Community')}
        description={t(
          'Talk with your neighbours in groups, and buy, sell or give away things in the marketplace. An administrator checks every post and listing before others see it.',
        )}
      />
      <MuteBanner mute={home.myMute} />
      <nav
        aria-label={t('Community pages')}
        className="flex flex-wrap gap-space-3"
      >
        <Link
          className={COMMUNITY_PRIMARY_LINK_CLASS}
          href="/community/marketplace"
        >
          {t('Marketplace')}
        </Link>
        <Link className={COMMUNITY_LINK_CLASS} href="/community/mine">
          {t('My Posts and Listings')}
        </Link>
      </nav>
      <section aria-labelledby="community-groups" className="grid gap-space-3">
        <h2 id="community-groups" className="text-heading">
          {t('Groups')}
        </h2>
        {home.groups.length === 0 ? (
          <EmptyState
            title={t('No Groups Yet')}
            description={t(
              'An administrator has not created any groups. Check back later.',
            )}
          />
        ) : (
          <ul className="grid gap-space-3">
            {home.groups.map((group) => (
              <li key={group.id}>
                <Card
                  title={group.name}
                  description={group.description ?? undefined}
                >
                  <div className="grid gap-space-3">
                    <p className="text-caption text-ink-muted">
                      {t(
                        group.memberCount === 1
                          ? '{count} member'
                          : '{count} members',
                        {
                          count: formatLocalizedNumber(
                            group.memberCount,
                            locale ?? 'en',
                          ),
                        },
                      )}
                      {group.latestPostAt
                        ? ` · ${t('Latest post {date} IST', { date: formatCommunityDateTime(group.latestPostAt, locale) })}`
                        : ` · ${t('No posts yet')}`}
                      {group.joined ? ` · ${t('You are a member')}` : ''}
                    </p>
                    {group.joined ? (
                      <Link
                        className={`inline-flex min-h-12 items-center ${COMMUNITY_LINK_CLASS}`}
                        href={`/community/groups/${group.id}`}
                      >
                        {t('Open {name}', { name: group.name })}
                      </Link>
                    ) : null}
                    <GroupMembershipForm group={group} actions={actions} />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Card
        title={t('Marketplace Alerts')}
        description={t(
          "We send a notification when a neighbour's new listing is approved.",
        )}
      >
        <AlertsForm
          enabled={home.preferences.newListingAlerts}
          action={actions.setPreferences}
        />
      </Card>
    </section>
  );
}

// Group feed
