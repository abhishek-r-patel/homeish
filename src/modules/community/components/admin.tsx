// Render the administrator's Community review queue, item decisions, groups and muted residents.
'use client';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { Card, ListItem } from '@/components/ui/record-display';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  type CommunityAdminGroups,
  type CommunityAdminItem,
  type CommunityAdminMutes,
  type CommunityAdminQueueResult,
  type CommunityMemberOption,
} from '@/modules/community/schemas/read-validation';
import {
  COMMUNITY_ADMIN_QUEUES,
  COMMUNITY_PAGE_SIZE,
  type CommunityAdminQueue,
  type CommunitySettingsResult,
  type CommunityTargetType,
} from '@/modules/community/schemas/validation-common';
import {
  COMMUNITY_LISTING_TYPE_LABELS,
  COMMUNITY_TARGET_LABELS,
  excerpt,
} from '@/modules/community/server/presentation';
import Link from 'next/link';
import { CommunityMuteSettingsCard, GroupForm } from './admin-forms';
import { CommunityAdminItemPanels } from './admin-item-panels';
import {
  CommunityAdminGroupList,
  CommunityMemberMuteSearch,
  CommunityMutedResidentList,
} from './admin-panels';
import { CommunityPhotoGallery, type CommunityPhotoUrls } from './photos';
import {
  COMMUNITY_LINK_CLASS,
  CommunityPageHeader,
  CommunityPager,
  CommunityStatusChip,
  authorLine,
  formatCommunityDateTime,
  formatCommunityPrice,
} from './shared';

export type CommunityAdminActions = {
  moderate: ModuleFormAction;
  mute: ModuleFormAction;
  unmute: ModuleFormAction;
  saveGroup: ModuleFormAction;
  archiveGroup: ModuleFormAction;
  saveSettings: ModuleFormAction;
};

const QUEUE_LABELS: Readonly<Record<CommunityAdminQueue, string>> = {
  pending: 'Waiting for Review',
  hidden: 'Hidden by Reports',
  reported: 'Reported',
  removed: 'Removed',
};

const QUEUE_EMPTY: Readonly<Record<CommunityAdminQueue, string>> = {
  pending: 'New posts and listings waiting for your approval appear here.',
  hidden: 'Items hidden after three different flats reported them appear here.',
  reported: 'Visible items with open reports appear here.',
  removed: 'Items you removed appear here for 30 days before they are erased.',
};

function AdminNav({ basePath }: { basePath: string }) {
  const { translate: t } = useUiTranslator();
  return (
    <nav
      aria-label={t('Community administration')}
      className="flex flex-wrap gap-space-4"
    >
      <Link className={COMMUNITY_LINK_CLASS} href={basePath}>
        {t('Review Queue')}
      </Link>
      <Link className={COMMUNITY_LINK_CLASS} href={`${basePath}/groups`}>
        {t('Groups')}
      </Link>
      <Link className={COMMUNITY_LINK_CLASS} href={`${basePath}/mutes`}>
        {t('Muted Residents')}
      </Link>
    </nav>
  );
}

// Queue

export function CommunityAdminQueueView({
  queue,
  result,
  page,
  basePath = '/admin/community',
}: {
  queue: CommunityAdminQueue;
  result: CommunityAdminQueueResult;
  page: number;
  basePath?: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  const queueHref = (value: CommunityAdminQueue, next = 1) => {
    const params = new URLSearchParams();
    if (value !== 'pending') params.set('queue', value);
    if (next > 1) params.set('page', String(next));
    const query = params.toString();
    return query ? `${basePath}?${query}` : basePath;
  };
  return (
    <section className="grid min-w-0 gap-space-5">
      <CommunityPageHeader
        title={t('Community')}
        description={t(
          'Approve new posts and listings, check reported items and manage groups. All times are India time (IST).',
        )}
      />
      <AdminNav basePath="/admin/community" />
      <nav
        aria-label={t('Review queues')}
        className="flex flex-wrap gap-x-space-4 gap-y-space-2"
      >
        {COMMUNITY_ADMIN_QUEUES.map((value) => (
          <Link
            key={value}
            className={COMMUNITY_LINK_CLASS}
            href={queueHref(value)}
            aria-current={queue === value ? 'page' : undefined}
          >
            {t(QUEUE_LABELS[value])}
          </Link>
        ))}
      </nav>
      <h2 className="text-heading">{t(QUEUE_LABELS[queue])}</h2>
      {result.items.length === 0 ? (
        <EmptyState
          title={t('Nothing Here')}
          description={t(QUEUE_EMPTY[queue])}
        />
      ) : (
        <ul className="grid gap-space-2">
          {result.items.map((item) => (
            <li key={`${item.targetType}-${item.targetId}`}>
              <ListItem
                href={`/admin/community/items/${item.targetType}/${item.targetId}`}
                title={
                  <span className="break-words">
                    {t(COMMUNITY_TARGET_LABELS[item.targetType])}:{' '}
                    {item.title ?? excerpt(item.excerpt ?? '', 120)}
                  </span>
                }
                secondary={
                  <span className="break-words">
                    {authorLine(item.authorName, item.authorUnitLabel, locale)}{' '}
                    · {formatCommunityDateTime(item.createdAt, locale)} IST
                    {item.openReports > 0
                      ? ` · ${t(item.openReports === 1 ? '{count} open report' : '{count} open reports', { count: formatLocalizedNumber(item.openReports, locale ?? 'en') })}`
                      : ''}
                  </span>
                }
                status={`community.${item.status}`}
              />
            </li>
          ))}
        </ul>
      )}
      <CommunityPager
        page={page}
        total={result.total}
        pageSize={COMMUNITY_PAGE_SIZE}
        href={(next) => queueHref(queue, next)}
      />
    </section>
  );
}

// Item detail

export function CommunityAdminItemView({
  detail,
  photoUrls,
  targetType,
  actions,
}: {
  detail: CommunityAdminItem;
  photoUrls: CommunityPhotoUrls;
  targetType: CommunityTargetType;
  actions: CommunityAdminActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  const { item } = detail;
  const target = t(COMMUNITY_TARGET_LABELS[targetType]);
  const price = formatCommunityPrice(item.pricePaise, locale);
  const paths = [...item.photos]
    .sort((a, b) => a.position - b.position)
    .map((photo) => photo.path);
  return (
    <section className="grid min-w-0 gap-space-5">
      <Link className={COMMUNITY_LINK_CLASS} href="/admin/community">
        {t('Back to the Review Queue')}
      </Link>
      <article className="grid min-w-0 gap-space-3">
        <div className="flex flex-wrap items-center gap-space-2">
          <h1 className="text-title font-semibold break-words">
            {item.title ? `${target}: ${item.title}` : target}
          </h1>
          <CommunityStatusChip status={item.status} />
        </div>
        <p className="text-caption text-ink-muted break-words">
          {authorLine(item.authorName, item.authorUnitLabel, locale)} ·{' '}
          {formatCommunityDateTime(item.createdAt, locale)} IST
          {item.groupName
            ? ` · ${t('Group: {name}', { name: item.groupName })}`
            : ''}
        </p>
        {item.listingType ? (
          <p className="text-body-strong">
            {t(COMMUNITY_LISTING_TYPE_LABELS[item.listingType])}
            {price ? ` · ${price}` : ''}
          </p>
        ) : null}
        {item.moderationReason ? (
          <Banner title={t('Recorded Reason')} tone="info">
            {item.moderationReason}
          </Banner>
        ) : null}
        {item.body ? (
          <p className="text-body break-words whitespace-pre-wrap">
            {item.body}
          </p>
        ) : null}
        {item.description ? (
          <p className="text-body break-words whitespace-pre-wrap">
            {item.description}
          </p>
        ) : null}
        {item.contactPhone ? (
          <p className="text-body">
            {t('Shared phone: {phone}', { phone: item.contactPhone })}
          </p>
        ) : null}
        {item.expiresAt ? (
          <p className="text-caption text-ink-muted">
            {item.closedAt
              ? t('Closed by the poster on {date} IST.', {
                  date: formatCommunityDateTime(item.closedAt, locale),
                })
              : t('Shown until {date} IST.', {
                  date: formatCommunityDateTime(item.expiresAt, locale),
                })}
          </p>
        ) : null}
        <CommunityPhotoGallery
          paths={paths}
          photoUrls={photoUrls}
          label={t('{item} Photos', { item: target })}
        />
      </article>
      <CommunityAdminItemPanels
        detail={detail}
        targetType={targetType}
        actions={actions}
      />
    </section>
  );
}

// Groups
export function CommunityAdminGroupsView({
  groups,
  actions,
}: {
  groups: CommunityAdminGroups;
  actions: CommunityAdminActions;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <section className="grid min-w-0 gap-space-5">
      <CommunityPageHeader
        title={t('Community Groups')}
        description={t(
          'Residents join the groups they like. Archived groups are hidden from residents and nothing new can be added.',
        )}
      />
      <AdminNav basePath="/admin/community" />
      <Card title={t('New Group')}>
        <GroupForm group={null} action={actions.saveGroup} />
      </Card>
      {groups.items.length === 0 ? (
        <EmptyState
          title={t('No Groups Yet')}
          description={t(
            'Create the first group, for example Gardening or Parents.',
          )}
        />
      ) : (
        <CommunityAdminGroupList groups={groups} actions={actions} />
      )}
    </section>
  );
}

export function CommunityAdminMutesView({
  mutes,
  members,
  search,
  settings,
  canEditSettings = true,
  actions,
  basePath = '/admin/community/mutes',
}: {
  mutes: CommunityAdminMutes;
  members: readonly CommunityMemberOption[] | null;
  search: string | null;
  settings: CommunitySettingsResult;
  canEditSettings?: boolean;
  actions: CommunityAdminActions;
  basePath?: string;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <section className="grid min-w-0 gap-space-5">
      <CommunityPageHeader
        title={t('Muted Residents')}
        description={t(
          'Muted residents can read but cannot post, list or reply until the mute ends or you lift it.',
        )}
      />
      <AdminNav basePath="/admin/community" />
      {canEditSettings ? (
        <CommunityMuteSettingsCard
          settings={settings}
          action={actions.saveSettings}
        />
      ) : null}
      {mutes.items.length === 0 ? (
        <EmptyState
          title={t('No One Is Muted')}
          description={t('Residents you mute appear here.')}
        />
      ) : (
        <CommunityMutedResidentList mutes={mutes} actions={actions} />
      )}
      <Card
        title={t('Mute a Resident')}
        description={t(
          'Search by name or flat. Muting replaces any earlier mute.',
        )}
      >
        <CommunityMemberMuteSearch
          members={members}
          search={search}
          actions={actions}
          basePath={basePath}
        />
      </Card>
    </section>
  );
}
