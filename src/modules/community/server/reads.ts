// Read resident and administrator Community workspaces through validated RPCs.
import 'server-only';
import { z } from 'zod';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import { AppError } from '../../../core/errors';
import { canAdminEditAllModuleSettings } from '../../../core/modules/setting-access';
import { signCommunityPhotos } from './photos';
import { callCommunityRpc, getContext, pageOffset } from './operation-context';
import {
  communityGroupIdInputSchema,
  communityListingIdInputSchema,
  communityPostIdInputSchema,
} from '../schemas/input-validation';
import {
  communityAdminGroupsSchema,
  communityAdminItemSchema,
  communityAdminMutesSchema,
  communityAdminQueueResultSchema,
  communityGroupFeedSchema,
  communityHomeSchema,
  communityListingDetailSchema,
  communityMarketplaceSchema,
  communityMemberOptionsSchema,
  communityMyItemsSchema,
  communityPostDetailSchema,
} from '../schemas/read-validation';
import {
  COMMUNITY_PAGE_SIZE,
  COMMUNITY_SEARCH_MAX,
  communityAdminQueueSchema,
  communityListingTypeFilterSchema,
  communitySettingsResultSchema,
  communityTargetTypeSchema,
  type CommunityAdminQueue,
  type CommunityListingType,
} from '../schemas/validation-common';
export async function getCommunityHome() {
  const { context, societyId } = await getContext('community:participate');
  return callCommunityRpc(
    context,
    'community_home',
    { p_society_id: societyId },
    communityHomeSchema,
    'Could not load Community. Refresh and retry.',
  );
}

// Non-members see the group card with a join button instead of a refusal.
export async function getCommunityGroupPage(groupId: unknown, page = 1) {
  const { context, societyId } = await getContext('community:participate');
  const values = parseModuleInput(communityGroupIdInputSchema, { groupId });
  const home = await callCommunityRpc(
    context,
    'community_home',
    { p_society_id: societyId },
    communityHomeSchema,
    'Could not load this group. Refresh and retry.',
  );
  const group = home.groups.find((item) => item.id === values.groupId);
  if (!group) throw new AppError('NOT_FOUND');
  if (!group.joined) {
    return { group, myMute: home.myMute, feed: null, photoUrls: {} };
  }
  const feed = await callCommunityRpc(
    context,
    'community_group_feed',
    {
      p_society_id: societyId,
      p_group_id: values.groupId,
      p_limit: COMMUNITY_PAGE_SIZE,
      p_offset: pageOffset(page),
    },
    communityGroupFeedSchema,
    'Could not load this group. Refresh and retry.',
  );
  const photoUrls = await signCommunityPhotos(
    context,
    societyId,
    feed.items.flatMap((item) => item.photoPaths),
    { verify: false },
  );
  return { group, myMute: home.myMute, feed, photoUrls };
}

export async function getCommunityPost(postId: unknown) {
  const { context, societyId } = await getContext('community:participate');
  const values = parseModuleInput(communityPostIdInputSchema, { postId });
  const detail = await callCommunityRpc(
    context,
    'community_post_get',
    { p_society_id: societyId, p_post_id: values.postId },
    communityPostDetailSchema,
    'Could not load this post. Refresh and retry.',
  );
  const photoUrls = await signCommunityPhotos(
    context,
    societyId,
    detail.photos.map((photo) => photo.path),
    { verify: true },
  );
  return { detail, photoUrls };
}

export async function getCommunityMarketplace(filter: {
  type: CommunityListingType | null;
  search: string | null;
  page: number;
}) {
  const { context, societyId } = await getContext('community:participate');
  const search = filter.search?.trim().slice(0, COMMUNITY_SEARCH_MAX) || null;
  const marketplace = await callCommunityRpc(
    context,
    'community_marketplace',
    {
      p_society_id: societyId,
      p_type: communityListingTypeFilterSchema.parse(filter.type),
      p_search: search,
      p_limit: COMMUNITY_PAGE_SIZE,
      p_offset: pageOffset(filter.page),
    },
    communityMarketplaceSchema,
    'Could not load the marketplace. Refresh and retry.',
  );
  const photoUrls = await signCommunityPhotos(
    context,
    societyId,
    marketplace.items.flatMap((item) =>
      item.firstPhotoPath ? [item.firstPhotoPath] : [],
    ),
    { verify: false },
  );
  return { marketplace, photoUrls };
}

export async function getCommunityListing(listingId: unknown) {
  const { context, societyId } = await getContext('community:participate');
  const values = parseModuleInput(communityListingIdInputSchema, {
    listingId,
  });
  const detail = await callCommunityRpc(
    context,
    'community_listing_get',
    { p_society_id: societyId, p_listing_id: values.listingId },
    communityListingDetailSchema,
    'Could not load this listing. Refresh and retry.',
  );
  const photoUrls = await signCommunityPhotos(
    context,
    societyId,
    detail.photos.map((photo) => photo.path),
    { verify: true },
  );
  return { detail, photoUrls };
}

export async function getCommunityMyItems() {
  const { context, societyId } = await getContext('community:participate');
  return callCommunityRpc(
    context,
    'community_my_items',
    { p_society_id: societyId },
    communityMyItemsSchema,
    'Could not load your posts and listings. Refresh and retry.',
  );
}

export async function getCommunityAdminQueue(queue: unknown, page = 1) {
  const { context, societyId } = await getContext('community:moderate');
  const value: CommunityAdminQueue = communityAdminQueueSchema.parse(queue);
  return callCommunityRpc(
    context,
    'community_admin_queue',
    {
      p_society_id: societyId,
      p_queue: value,
      p_limit: COMMUNITY_PAGE_SIZE,
      p_offset: pageOffset(page),
    },
    communityAdminQueueResultSchema,
    'Could not load the review queue. Refresh and retry.',
  );
}

export async function getCommunityAdminItem(
  targetType: unknown,
  targetId: unknown,
) {
  const { context, societyId } = await getContext('community:moderate');
  const type = communityTargetTypeSchema.safeParse(targetType);
  const id = z.uuid().safeParse(targetId);
  if (!type.success || !id.success) throw new AppError('NOT_FOUND');
  const detail = await callCommunityRpc(
    context,
    'community_admin_item_get',
    {
      p_society_id: societyId,
      p_target_type: type.data,
      p_target_id: id.data,
    },
    communityAdminItemSchema,
    'Could not load this item. Refresh and retry.',
  );
  const photoUrls = await signCommunityPhotos(
    context,
    societyId,
    detail.item.photos.map((photo) => photo.path),
    { verify: true },
  );
  return { detail, photoUrls, targetType: type.data };
}

export async function getCommunityAdminGroups() {
  const { context, societyId } = await getContext('community:moderate');
  return callCommunityRpc(
    context,
    'community_admin_groups',
    { p_society_id: societyId },
    communityAdminGroupsSchema,
    'Could not load groups. Refresh and retry.',
  );
}

export async function getCommunityAdminMutes(search: string | null) {
  const { context, societyId } = await getContext('community:moderate');
  const term = search?.trim().slice(0, COMMUNITY_SEARCH_MAX) || null;
  const [mutes, members, settings, canEditSettings] = await Promise.all([
    callCommunityRpc(
      context,
      'community_admin_mutes',
      { p_society_id: societyId },
      communityAdminMutesSchema,
      'Could not load muted residents. Refresh and retry.',
    ),
    term
      ? callCommunityRpc(
          context,
          'community_member_options',
          { p_society_id: societyId, p_search: term, p_limit: 20 },
          communityMemberOptionsSchema,
          'Could not search residents. Refresh and retry.',
        )
      : Promise.resolve(null),
    callCommunityRpc(
      context,
      'community_settings_get',
      { p_society_id: societyId },
      communitySettingsResultSchema,
      'Could not load the muted-resident settings. Refresh and retry.',
    ),
    canAdminEditAllModuleSettings('community', context),
  ]);
  return {
    mutes,
    members: members?.items ?? null,
    search: term,
    settings,
    canEditSettings,
  };
}
