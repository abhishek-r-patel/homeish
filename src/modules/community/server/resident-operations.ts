// Apply resident Community posts, listings, replies, reports and photo operations.
import 'server-only';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import { enforceRateLimit } from '../../../core/rate-limit';
import { issueCommunityPhotoUpload } from './photos';
import {
  callCommunityRpc,
  getContext,
  mapCommunityError,
  pushFor,
} from './operation-context';
import {
  communityDeletedResultSchema,
  communityGroupIdInputSchema,
  communityGroupJoinResultSchema,
  communityListingCreateInputSchema,
  communityListingCreateResultSchema,
  communityListingIdInputSchema,
  communityListingRenewResultSchema,
  communityListingStatusResultSchema,
  communityListingUpdateInputSchema,
  communityListingUpdateResultSchema,
  communityPostCreateInputSchema,
  communityPostCreateResultSchema,
  communityPostIdInputSchema,
  communityPostStatusResultSchema,
  communityPostUpdateInputSchema,
  communityPostUpdateResultSchema,
  communityPreferencesInputSchema,
  communityPreferencesResultSchema,
  communityReplyCreateInputSchema,
  communityReplyCreateResultSchema,
  communityReplyIdInputSchema,
  communityReportInputSchema,
  communityReportResultSchema,
} from '../schemas/input-validation';
export async function prepareCommunityPhotoUpload(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  await enforceRateLimit(
    'fileUploadUserHourly',
    context.userId,
    context.requestId,
  );
  try {
    return await issueCommunityPhotoUpload(context, societyId, input);
  } catch (error) {
    return mapCommunityError(error);
  }
}

export async function setCommunityGroupMembership(
  input: unknown,
  join: boolean,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityGroupIdInputSchema, input);
  return callCommunityRpc(
    context,
    join ? 'community_group_join' : 'community_group_leave',
    {
      p_society_id: societyId,
      p_group_id: values.groupId,
      p_request_id: context.requestId,
    },
    communityGroupJoinResultSchema,
    join
      ? 'You were not added to the group. Refresh and retry.'
      : 'You did not leave the group. Refresh and retry.',
  );
}

export async function createCommunityPost(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityPostCreateInputSchema, input);
  const result = await callCommunityRpc(
    context,
    'community_post_create',
    {
      p_society_id: societyId,
      p_group_id: values.groupId,
      p_client_request_id: values.clientRequestId,
      p_body: values.body,
      p_photo_paths: values.photoPaths,
      p_request_id: context.requestId,
    },
    communityPostCreateResultSchema,
    'Your post was not sent. Check it and retry.',
  );
  await pushFor(context);
  return result;
}

export async function updateCommunityPost(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityPostUpdateInputSchema, input);
  return callCommunityRpc(
    context,
    'community_post_update',
    {
      p_society_id: societyId,
      p_post_id: values.postId,
      p_expected_version: values.expectedVersion,
      p_body: values.body,
      p_photo_paths: values.photoPaths,
      p_request_id: context.requestId,
    },
    communityPostUpdateResultSchema,
    'Your changes were not saved. Check them and retry.',
  );
}

export async function withdrawCommunityPost(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityPostIdInputSchema, input);
  return callCommunityRpc(
    context,
    'community_post_withdraw',
    {
      p_society_id: societyId,
      p_post_id: values.postId,
      p_request_id: context.requestId,
    },
    communityPostStatusResultSchema,
    'Your post was not deleted. Refresh and retry.',
  );
}

export async function createCommunityListing(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityListingCreateInputSchema, input);
  const result = await callCommunityRpc(
    context,
    'community_listing_create',
    {
      p_society_id: societyId,
      p_client_request_id: values.clientRequestId,
      p_listing: values.listing,
      p_photo_paths: values.photoPaths,
      p_request_id: context.requestId,
    },
    communityListingCreateResultSchema,
    'Your listing was not sent. Check it and retry.',
  );
  await pushFor(context);
  return result;
}

export async function updateCommunityListing(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityListingUpdateInputSchema, input);
  return callCommunityRpc(
    context,
    'community_listing_update',
    {
      p_society_id: societyId,
      p_listing_id: values.listingId,
      p_expected_version: values.expectedVersion,
      p_listing: values.listing,
      p_photo_paths: values.photoPaths,
      p_request_id: context.requestId,
    },
    communityListingUpdateResultSchema,
    'Your changes were not saved. Check them and retry.',
  );
}

const LISTING_ACTIONS = {
  withdraw: {
    rpc: 'community_listing_withdraw',
    failure: 'Your listing was not deleted. Refresh and retry.',
  },
  close: {
    rpc: 'community_listing_close',
    failure: 'Your listing was not closed. Refresh and retry.',
  },
} as const;

export async function changeCommunityListing(
  input: unknown,
  action: keyof typeof LISTING_ACTIONS,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityListingIdInputSchema, input);
  return callCommunityRpc(
    context,
    LISTING_ACTIONS[action].rpc,
    {
      p_society_id: societyId,
      p_listing_id: values.listingId,
      p_request_id: context.requestId,
    },
    communityListingStatusResultSchema,
    LISTING_ACTIONS[action].failure,
  );
}

export async function renewCommunityListing(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityListingIdInputSchema, input);
  return callCommunityRpc(
    context,
    'community_listing_renew',
    {
      p_society_id: societyId,
      p_listing_id: values.listingId,
      p_request_id: context.requestId,
    },
    communityListingRenewResultSchema,
    'Your listing was not renewed. Refresh and retry.',
  );
}

export async function createCommunityReply(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityReplyCreateInputSchema, input);
  const result = await callCommunityRpc(
    context,
    'community_reply_create',
    {
      p_society_id: societyId,
      p_target_type: values.targetType,
      p_target_id: values.targetId,
      p_client_request_id: values.clientRequestId,
      p_body: values.body,
      p_request_id: context.requestId,
    },
    communityReplyCreateResultSchema,
    'Your reply was not sent. Check it and retry.',
  );
  await pushFor(context);
  return result;
}

export async function deleteCommunityReply(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityReplyIdInputSchema, input);
  return callCommunityRpc(
    context,
    'community_reply_delete',
    {
      p_society_id: societyId,
      p_reply_id: values.replyId,
      p_request_id: context.requestId,
    },
    communityDeletedResultSchema,
    'Your reply was not deleted. Refresh and retry.',
  );
}

export async function reportCommunityItem(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityReportInputSchema, input);
  const result = await callCommunityRpc(
    context,
    'community_report',
    {
      p_society_id: societyId,
      p_target_type: values.targetType,
      p_target_id: values.targetId,
      p_reason: values.reason,
      p_note: values.note,
      p_request_id: context.requestId,
    },
    communityReportResultSchema,
    'Your report was not sent. Refresh and retry.',
  );
  if (result.hidden) await pushFor(context);
  return result;
}

export async function setCommunityPreferences(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'community:participate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityPreferencesInputSchema, input);
  return callCommunityRpc(
    context,
    'community_preferences_set',
    {
      p_society_id: societyId,
      p_new_listing_alerts: values.newListingAlerts,
      p_request_id: context.requestId,
    },
    communityPreferencesResultSchema,
    'Your alert setting was not saved. Refresh and retry.',
  );
}

// Administrator reads
