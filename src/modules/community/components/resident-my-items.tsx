// Render the resident-owned posts and marketplace listings.
'use client';
import { EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { ListItem } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { type CommunityMyItems } from '@/modules/community/schemas/read-validation';
import {
  COMMUNITY_LISTING_TYPE_LABELS,
  excerpt,
  listingStateFromFlags,
} from '@/modules/community/server/presentation';
import Link from 'next/link';
import { useId, useState } from 'react';
import {
  COMMUNITY_LINK_CLASS,
  CommunityPageHeader,
  formatCommunityDateTime,
} from './shared';

export function CommunityMyItemsView({ items }: { items: CommunityMyItems }) {
  const { locale, translate: t } = useUiTranslator();
  const [view, setView] = useState<'listings' | 'posts'>('listings');
  const id = useId();
  return (
    <section className="grid min-w-0 gap-space-5">
      <Link className={COMMUNITY_LINK_CLASS} href="/community">
        {t('Back to Community')}
      </Link>
      <CommunityPageHeader
        title={t('My Posts and Listings')}
        description={t(
          'Everything you have posted, including items waiting for review, rejected or removed. Rejected, removed and deleted items are erased 30 days later.',
        )}
      />
      <SelectInput
        id={`${id}-view`}
        label={t('Show')}
        value={view}
        options={[
          {
            value: 'listings',
            label: t('Listings ({count})', {
              count: formatLocalizedNumber(
                items.listings.length,
                locale ?? 'en',
              ),
            }),
          },
          {
            value: 'posts',
            label: t('Posts ({count})', {
              count: formatLocalizedNumber(items.posts.length, locale ?? 'en'),
            }),
          },
        ]}
        onChange={(event) =>
          setView(event.currentTarget.value === 'posts' ? 'posts' : 'listings')
        }
      />
      {view === 'listings' ? (
        items.listings.length === 0 ? (
          <EmptyState
            title={t('No Listings Yet')}
            description={t('Your marketplace listings will appear here.')}
            action={
              <Link
                className={COMMUNITY_LINK_CLASS}
                href="/community/marketplace/new"
              >
                {t('Create a Listing')}
              </Link>
            }
          />
        ) : (
          <ul className="grid gap-space-2">
            {items.listings.map((item) => {
              const state = listingStateFromFlags(item);
              return (
                <li key={item.id}>
                  <ListItem
                    href={`/community/marketplace/${item.id}`}
                    title={<span className="break-words">{item.title}</span>}
                    secondary={
                      <span className="break-words">
                        {t(COMMUNITY_LISTING_TYPE_LABELS[item.listingType])} ·{' '}
                        {formatCommunityDateTime(item.createdAt, locale)} IST
                        {item.moderationReason
                          ? ` · ${t('Reason: {reason}', { reason: item.moderationReason })}`
                          : ''}
                      </span>
                    }
                    status={
                      state === 'live'
                        ? 'community.approved'
                        : `community.${state}`
                    }
                  />
                </li>
              );
            })}
          </ul>
        )
      ) : items.posts.length === 0 ? (
        <EmptyState
          title={t('No Posts Yet')}
          description={t(
            'Join a group and share something with your neighbours.',
          )}
        />
      ) : (
        <ul className="grid gap-space-2">
          {items.posts.map((item) => (
            <li key={item.id}>
              <ListItem
                href={`/community/posts/${item.id}`}
                title={
                  <span className="break-words">{excerpt(item.body, 80)}</span>
                }
                secondary={
                  <span className="break-words">
                    {item.groupName ? `${item.groupName} · ` : ''}
                    {formatCommunityDateTime(item.createdAt, locale)} IST
                    {item.moderationReason
                      ? ` · ${t('Reason: {reason}', { reason: item.moderationReason })}`
                      : ''}
                  </span>
                }
                status={`community.${item.status}`}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
