// Authorise P81 review, custody and expiring handover-release operations.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import { enforceRateLimit } from '../rate-limit';
import { sendNotificationPushesForRequest } from '../privileged/notification-delivery';
import {
  committeeContext,
  committeeStatusResultSchema,
  committeeUuidResultSchema,
} from './committee-operations';
import {
  committeeCustodyChecksSchema,
  committeeCustodyRecordInputSchema,
  committeeReceiptSchema,
  committeeReleaseItemSchema,
  committeeReleasePrepareInputSchema,
  committeeReleaseRevokeInputSchema,
  committeeReleaseStartInputSchema,
  committeeReviewDecisionInputSchema,
  committeeSettingPreviewInputSchema,
  committeeSettingSaveInputSchema,
  committeeSettingsSchema,
} from './committee-schemas';

export async function getCommitteeSettings() {
  const { context, societyId } = await committeeContext('committee:read');
  return callModuleRpc(
    context,
    'committee_settings_get',
    { p_society_id: societyId },
    committeeSettingsSchema,
    'Could not load committee review settings.',
  );
}

export async function previewCommitteeSetting(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(committeeSettingPreviewInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    false,
    requestId,
  );
  return callModuleRpc(
    context,
    'committee_setting_preview',
    {
      p_society_id: societyId,
      p_requested_value: values.requestedValue,
    },
    z
      .object({
        current_value: z.boolean(),
        requested_value: z.boolean(),
        requires_confirmation: z.boolean(),
        affected_transfers: z.array(z.unknown()),
        affected_count: z.number().int().min(0),
        version: z.number().int().min(1),
      })
      .strict(),
    'Could not preview the review setting change.',
  );
}

export async function saveCommitteeSetting(input: unknown, requestId: string) {
  const values = parseModuleInput(committeeSettingSaveInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_setting_save',
    {
      p_society_id: societyId,
      p_requested_value: values.requestedValue,
      p_reason: values.reason,
      p_expected_version: values.expectedVersion,
      p_confirmed_impact: values.confirmedImpact,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    committeeStatusResultSchema,
    'The affected handovers changed. Preview again.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function decideCommitteeReview(input: unknown, requestId: string) {
  const values = parseModuleInput(committeeReviewDecisionInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:review',
    true,
    requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_review_decide',
    {
      p_society_id: societyId,
      p_review_id: values.reviewId,
      p_approve: values.approve,
      p_note: values.note,
      p_request_id: context.requestId,
    },
    committeeStatusResultSchema,
    'A different administrator must make the current review decision.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function recordCommitteeCustody(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(committeeCustodyRecordInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_custody_record',
    {
      p_society_id: societyId,
      p_check_id: values.checkId,
      p_result: values.result,
      p_finding: values.finding,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    committeeStatusResultSchema,
    'The custody check changed or its review is incomplete.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function getCommitteeCustodyChecks() {
  const { context, societyId } = await committeeContext('committee:read');
  return callModuleRpc(
    context,
    'committee_custody_checks_get',
    { p_society_id: societyId },
    committeeCustodyChecksSchema,
    'Could not load committee custody checks.',
  );
}

export async function prepareCommitteeRelease(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(committeeReleasePrepareInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  return callModuleRpc(
    context,
    'committee_release_prepare',
    {
      p_society_id: societyId,
      p_transfer_id: values.transferId,
      p_receipt_id: values.receiptId,
      p_recipient_party_id: values.recipientPartyId,
      p_selected_inventory_ids: values.selectedInventoryIds,
      p_include_receipt: values.includeReceipt,
      p_include_index: values.includeIndex,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({ id: z.uuid(), status: z.string() }).passthrough(),
    'Check the recipient, file sources and 25-file/25 MB limit.',
  );
}

export async function startCommitteeRelease(input: unknown, requestId: string) {
  const values = parseModuleInput(committeeReleaseStartInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  await enforceRateLimit(
    'exportsUserHourly',
    context.userId,
    context.requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_release_start',
    {
      p_society_id: societyId,
      p_release_id: values.releaseId,
      p_reason: values.reason,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    committeeStatusResultSchema,
    'Prepare the current release and check for changed evidence.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function revokeCommitteeRelease(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(committeeReleaseRevokeInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  return callModuleRpc(
    context,
    'committee_release_revoke',
    {
      p_society_id: societyId,
      p_release_id: values.releaseId,
      p_expected_version: values.expectedVersion,
      p_reason: values.reason,
      p_request_id: context.requestId,
    },
    committeeUuidResultSchema,
    'The release changed or was already closed.',
  );
}

export async function getCommitteeReceipt(receiptId: string) {
  const id = parseModuleInput(z.uuid(), receiptId);
  const { context, societyId } = await committeeContext('committee:read');
  return callModuleRpc(
    context,
    'committee_receipt_get',
    { p_society_id: societyId, p_receipt_id: id },
    committeeReceiptSchema,
    'Could not load the handover receipt. Refresh and retry.',
  );
}

export async function getCommitteeReleaseItem(
  releaseId: string,
  itemId: string,
  requestId: string,
) {
  const values = parseModuleInput(
    z.object({ releaseId: z.uuid(), itemId: z.uuid() }).strict(),
    { releaseId, itemId },
  );
  const { context, societyId } = await committeeContext(
    'committee:read',
    false,
    requestId,
  );
  return callModuleRpc(
    context,
    'committee_release_item_get',
    {
      p_society_id: societyId,
      p_release_id: values.releaseId,
      p_item_id: values.itemId,
      p_request_id: context.requestId,
    },
    committeeReleaseItemSchema,
    'This handover item is no longer available.',
  );
}
