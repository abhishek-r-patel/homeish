// Render the resident marketplace list, filters and paging.
'use client';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { ListItem } from '@/components/ui/record-display';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { type CommunityMarketplace } from '@/modules/community/schemas/read-validation';
import {
  COMMUNITY_LISTING_TYPES,
  COMMUNITY_PAGE_SIZE,
  COMMUNITY_SEARCH_MAX,
  type CommunityListingType,
} from '@/modules/community/schemas/validation-common';
import { COMMUNITY_LISTING_TYPE_LABELS } from '@/modules/community/server/presentation';
import Link from 'next/link';
import { useId } from 'react';
import { CommunityThumbnail, type CommunityPhotoUrls } from './photos';
import {
  COMMUNITY_LINK_CLASS,
  COMMUNITY_PRIMARY_LINK_CLASS,
  CommunityPageHeader,
  CommunityPager,
  authorLine,
  formatCommunityDateTime,
  formatCommunityPrice,
} from './shared';

export type CommunityMarketplaceFilter = {
  type: CommunityListingType | null;
  search: string | null;
  page: number;
};

function marketplaceHref(
  basePath: string,
  filter: Partial<CommunityMarketplaceFilter>,
) {
  const params = new URLSearchParams();
  if (filter.type) params.set('type', filter.type);
  if (filter.search) params.set('q', filter.search);
  if (filter.page && filter.page > 1) params.set('page', String(filter.page));
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function CommunityMarketplaceView({
  marketplace,
  photoUrls,
  filter,
  basePath = '/community/marketplace',
}: {
  marketplace: CommunityMarketplace;
  photoUrls: CommunityPhotoUrls;
  filter: CommunityMarketplaceFilter;
  basePath?: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  return (
    <section className="grid min-w-0 gap-space-5">
      <Link className={COMMUNITY_LINK_CLASS} href="/community">
        {t('Back to Community')}
      </Link>
      <CommunityPageHeader
        title={t('Marketplace')}
        description={t(
          'Items for sale, free to a good home, wanted, lost and found in your society. Listings stay up for 30 days after approval. Homeish does not handle payments.',
        )}
      />
      <div className="flex flex-wrap gap-space-3">
        <Link
          className={COMMUNITY_PRIMARY_LINK_CLASS}
          href="/community/marketplace/new"
        >
          {t('New listing')}
        </Link>
        <Link className={COMMUNITY_LINK_CLASS} href="/community/mine">
          {t('My listings')}
        </Link>
      </div>
      <nav
        aria-label={t('Listing types')}
        className="flex flex-wrap gap-x-space-4 gap-y-space-2"
      >
        {[null, ...COMMUNITY_LISTING_TYPES].map((value) => (
          <Link
            key={value ?? 'all'}
            className={COMMUNITY_LINK_CLASS}
            href={marketplaceHref(basePath, {
              type: value,
              search: filter.search,
            })}
            aria-current={filter.type === value ? 'page' : undefined}
          >
            {t(value ? COMMUNITY_LISTING_TYPE_LABELS[value] : 'All')}
          </Link>
        ))}
      </nav>
      <form
        action={basePath}
        method="get"
        role="search"
        className="grid min-w-0 gap-space-3 medium:grid-cols-[1fr_auto] medium:items-end"
      >
        {filter.type ? (
          <input type="hidden" name="type" value={filter.type} />
        ) : null}
        <TextInput
          id={`${id}-search`}
          name="q"
          type="search"
          label={t('Search listings')}
          defaultValue={filter.search ?? ''}
          maxLength={COMMUNITY_SEARCH_MAX}
          autoComplete="off"
        />
        <Button type="submit" variant="secondary">
          {t('Search')}
        </Button>
      </form>
      {marketplace.items.length === 0 ? (
        <EmptyState
          title={t(
            filter.search || filter.type
              ? 'No matching listings'
              : 'No listings yet',
          )}
          description={t(
            filter.search || filter.type
              ? 'Try another type or search word.'
              : 'Post the first listing for your neighbours.',
          )}
        />
      ) : (
        <ul className="grid gap-space-2">
          {marketplace.items.map((item) => {
            const price = formatCommunityPrice(item.pricePaise, locale);
            return (
              <li key={item.id}>
                <ListItem
                  href={`/community/marketplace/${item.id}`}
                  title={<span className="break-words">{item.title}</span>}
                  secondary={
                    <span className="break-words">
                      {t(COMMUNITY_LISTING_TYPE_LABELS[item.listingType])}
                      {price ? ` · ${price}` : ''} ·{' '}
                      {authorLine(
                        item.authorName,
                        item.authorUnitLabel,
                        locale,
                      )}
                      {item.approvedAt
                        ? ` · ${formatCommunityDateTime(item.approvedAt, locale)} IST`
                        : ''}
                      {item.replyCount > 0
                        ? ` · ${t(item.replyCount === 1 ? '{count} reply' : '{count} replies', { count: formatLocalizedNumber(item.replyCount, locale ?? 'en') })}`
                        : ''}
                    </span>
                  }
                  trailing={
                    <CommunityThumbnail
                      path={item.firstPhotoPath}
                      photoUrls={photoUrls}
                    />
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
      <CommunityPager
        page={filter.page}
        total={marketplace.total}
        pageSize={COMMUNITY_PAGE_SIZE}
        href={(page) => marketplaceHref(basePath, { ...filter, page })}
      />
    </section>
  );
}

// Listing form (new and pending edit)
