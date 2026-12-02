// Apply administrator Community moderation, group, mute and settings operations.
import 'server-only';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import { callCommunityRpc, getContext, pushFor } from './operation-context';
import {
  communityGroupArchiveInputSchema,
  communityGroupArchiveResultSchema,
  communityGroupSaveInputSchema,
  communityGroupSaveResultSchema,
  communityModerateInputSchema,
  communityModerateResultSchema,
  communityMuteInputSchema,
  communityMuteResultSchema,
  communityUnmuteInputSchema,
  communityUnmuteResultSchema,
} from '../schemas/input-validation';
import {
  communitySettingsInputSchema,
  communitySettingsResultSchema,
} from '../schemas/validation-common';
export async function updateCommunitySettings(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'community:moderate',
    true,
    requestId,
  );
  const values = parseModuleInput(communitySettingsInputSchema, input);
  return callCommunityRpc(
    context,
    'community_settings_update',
    {
      p_society_id: societyId,
      p_settings: values.settings,
      p_expected_updated_at: values.expectedUpdatedAt,
      p_request_id: context.requestId,
    },
    communitySettingsResultSchema,
    'The settings were not saved. Refresh and retry.',
  );
}
export async function saveCommunityGroup(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:moderate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityGroupSaveInputSchema, input);
  return callCommunityRpc(
    context,
    'community_group_save',
    {
      p_society_id: societyId,
      p_group_id: values.groupId,
      p_expected_version: values.expectedVersion,
      p_name: values.name,
      p_description: values.description,
      p_request_id: context.requestId,
    },
    communityGroupSaveResultSchema,
    'The group was not saved. Check the name and retry.',
  );
}

export async function archiveCommunityGroup(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:moderate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityGroupArchiveInputSchema, input);
  return callCommunityRpc(
    context,
    'community_group_archive',
    {
      p_society_id: societyId,
      p_group_id: values.groupId,
      p_expected_version: values.expectedVersion,
      p_archived: values.archived,
      p_request_id: context.requestId,
    },
    communityGroupArchiveResultSchema,
    'The group was not updated. Refresh and retry.',
  );
}

export async function moderateCommunityItem(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:moderate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityModerateInputSchema, input);
  const result = await callCommunityRpc(
    context,
    'community_moderate',
    {
      p_society_id: societyId,
      p_target_type: values.targetType,
      p_target_id: values.targetId,
      p_action: values.action,
      p_reason: values.reason,
      p_request_id: context.requestId,
    },
    communityModerateResultSchema,
    'The decision was not saved. Refresh and retry.',
  );
  await pushFor(context);
  return result;
}

export async function muteCommunityMember(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:moderate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityMuteInputSchema, input);
  const result = await callCommunityRpc(
    context,
    'community_mute',
    {
      p_society_id: societyId,
      p_membership_id: values.membershipId,
      p_duration: values.duration,
      p_reason: values.reason,
      p_request_id: context.requestId,
    },
    communityMuteResultSchema,
    'The resident was not muted. Refresh and retry.',
  );
  await pushFor(context);
  return result;
}

export async function unmuteCommunityMember(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'community:moderate',
    true,
    requestId,
  );
  const values = parseModuleInput(communityUnmuteInputSchema, input);
  const result = await callCommunityRpc(
    context,
    'community_unmute',
    {
      p_society_id: societyId,
      p_membership_id: values.membershipId,
      p_request_id: context.requestId,
    },
    communityUnmuteResultSchema,
    'The mute was not lifted. Refresh and retry.',
  );
  if (result.lifted) await pushFor(context);
  return result;
}
