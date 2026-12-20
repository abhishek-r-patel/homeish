// Authorise P81 committee terms, handovers, decisions, custody and releases.
import 'server-only';
import { z } from 'zod';
import { authorizeRequest } from '../permissions/authorize';
import { AppError, createRequestId } from '../errors';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import { enforceRateLimit } from '../rate-limit';
import { sendNotificationPushesForRequest } from '../privileged/notification-delivery';
import { buildRequestContext } from '../tenancy/request-context';
import {
  committeeAccessConfirmInputSchema,
  committeeAppointmentSaveInputSchema,
  committeeCirculateInputSchema,
  committeeCompleteInputSchema,
  committeeGapOpenInputSchema,
  committeeGapReassignInputSchema,
  committeeGapResolveInputSchema,
  committeeItemSaveInputSchema,
  committeePrepareInputSchema,
  committeeReceiptIssueInputSchema,
  committeeReceiptListSchema,
  committeeRegisterSchema,
  committeeReleasesSchema,
  committeeReplyInputSchema,
  committeeSectionSaveInputSchema,
  committeeTermSaveInputSchema,
  committeeTransferListSchema,
  committeeTransferOpenInputSchema,
  committeeTransferSchema,
} from './committee-schemas';

export type CommitteePermission =
  | 'committee:read'
  | 'committee:manage'
  | 'committee:respond'
  | 'committee:review';

export async function committeeContext(
  permission: CommitteePermission,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit(
      'otherWritesUserMinute',
      context.userId,
      context.requestId,
    );
  }
  return { context, societyId: context.societyId };
}

export const committeeUuidResultSchema = z.uuid();
const uuidResultSchema = committeeUuidResultSchema;
export const committeeStatusResultSchema = z
  .object({ status: z.string() })
  .passthrough();
const statusResultSchema = committeeStatusResultSchema;

export async function getCommitteeRegister() {
  const { context, societyId } = await committeeContext('committee:read');
  return callModuleRpc(
    context,
    'committee_register_get',
    { p_society_id: societyId },
    committeeRegisterSchema,
    'Could not load the committee register. Refresh and retry.',
  );
}

export async function getCommitteeTransfers() {
  const { context, societyId } = await committeeContext('committee:read');
  return callModuleRpc(
    context,
    'committee_transfers_list',
    { p_society_id: societyId },
    committeeTransferListSchema,
    'Could not load committee handovers. Refresh and retry.',
  );
}

export async function getCommitteeTransfer(transferId: unknown) {
  const id = parseModuleInput(z.uuid(), transferId);
  const { context, societyId } = await committeeContext('committee:read');
  return callModuleRpc(
    context,
    'committee_transfer_get',
    { p_society_id: societyId, p_transfer_id: id },
    committeeTransferSchema,
    'Could not load this handover. Refresh and retry.',
  );
}

export async function getCommitteeTransferReceipts(transferId: unknown) {
  const id = parseModuleInput(z.uuid(), transferId);
  const { context, societyId } = await committeeContext('committee:read');
  return callModuleRpc(
    context,
    'committee_transfer_receipts_list',
    { p_society_id: societyId, p_transfer_id: id },
    committeeReceiptListSchema,
    'Could not load handover receipts. Refresh and retry.',
  );
}

export async function getCommitteeReleases(transferId: unknown) {
  const id = parseModuleInput(z.uuid(), transferId);
  const { context, societyId } = await committeeContext('committee:read');
  return callModuleRpc(
    context,
    'committee_releases_get',
    { p_society_id: societyId, p_transfer_id: id },
    committeeReleasesSchema,
    'Could not load handover releases. Refresh and retry.',
  );
}

export async function saveCommitteeTerm(input: unknown, requestId: string) {
  const values = parseModuleInput(committeeTermSaveInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_term_save',
    {
      p_society_id: societyId,
      p_term_id: values.termId,
      p_title: values.title,
      p_starts_on: values.startsOn,
      p_ends_on: values.endsOn,
      p_status: values.status,
      p_authority_kind: values.authorityKind,
      p_authority_reference: values.authorityReference,
      p_note: values.note,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    uuidResultSchema,
    'Check the term dates and authority reference.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function saveCommitteeAppointment(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(committeeAppointmentSaveInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_appointment_save',
    {
      p_society_id: societyId,
      p_appointment_id: values.appointmentId,
      p_term_id: values.termId,
      p_post_name: values.postName,
      p_holder_membership_id: values.holderMembershipId,
      p_management_role: values.managementRole,
      p_state: values.state,
      p_authority_kind: values.authorityKind,
      p_authority_reference: values.authorityReference,
      p_starts_on: values.startsOn,
      p_ends_on: values.endsOn,
      p_overlap_review_on: values.overlapReviewOn,
      p_note: values.note,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    uuidResultSchema,
    'Check the holder, post, role and dates.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function openCommitteeTransfer(input: unknown, requestId: string) {
  const values = parseModuleInput(committeeTransferOpenInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_transfer_open',
    {
      p_society_id: societyId,
      p_term_id: values.termId,
      p_title: values.title,
      p_cutoff_on: values.cutoffOn,
      p_parties: values.parties.map((party) => ({
        appointment_id: party.appointmentId,
        membership_id: party.membershipId,
        party_role: party.partyRole,
      })),
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    uuidResultSchema,
    'Choose current outgoing and incoming or continuing parties.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function saveCommitteeSection(input: unknown, requestId: string) {
  const values = parseModuleInput(committeeSectionSaveInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  return callModuleRpc(
    context,
    'committee_transfer_section_save',
    {
      p_society_id: societyId,
      p_section_id: values.sectionId,
      p_responsible_membership_id: values.responsibleMembershipId,
      p_safe_summary: values.safeSummary,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    uuidResultSchema,
    'Assign an active handover party and check the section.',
  );
}

export async function saveCommitteeInventoryItem(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(committeeItemSaveInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  return callModuleRpc(
    context,
    'committee_transfer_item_save',
    {
      p_society_id: societyId,
      p_item_id: values.itemId,
      p_section_id: values.sectionId,
      p_source_kind: values.sourceKind,
      p_source_id: values.sourceId,
      p_safe_title: values.safeTitle,
      p_safe_summary: values.safeSummary,
      p_source_version: values.sourceVersion,
      p_availability: values.availability,
      p_omission_reason: values.omissionReason,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    uuidResultSchema,
    'Check the source, availability and version.',
  );
}

export async function prepareCommitteeInventory(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(committeePrepareInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  return callModuleRpc(
    context,
    'committee_transfer_inventory_prepare',
    {
      p_society_id: societyId,
      p_transfer_id: values.transferId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.object({ version: z.number().int().min(1) }).passthrough(),
    'The handover changed. Refresh and prepare again.',
  );
}

export async function circulateCommitteeTransfer(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(committeeCirculateInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_transfer_circulate',
    {
      p_society_id: societyId,
      p_transfer_id: values.transferId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    uuidResultSchema,
    'Assign every section and prepare the current inventory.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function replyCommitteeTransfer(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(committeeReplyInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:respond',
    true,
    requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_transfer_reply',
    {
      p_society_id: societyId,
      p_transfer_id: values.transferId,
      p_section_id: values.sectionId,
      p_party_id: values.partyId,
      p_decision: values.decision,
      p_note: values.note,
      p_expected_section_version: values.expectedSectionVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    uuidResultSchema,
    'The section changed. Refresh before replying.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function openCommitteeGap(input: unknown, requestId: string) {
  const values = parseModuleInput(committeeGapOpenInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_transfer_gap_open',
    {
      p_society_id: societyId,
      p_transfer_id: values.transferId,
      p_section_id: values.sectionId,
      p_reply_id: values.replyId,
      p_owner_membership_id: values.ownerMembershipId,
      p_reason: values.reason,
      p_due_on: values.dueOn,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    uuidResultSchema,
    'Choose an active owner, a due date and an evidence-based reason.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function resolveCommitteeGap(input: unknown, requestId: string) {
  const values = parseModuleInput(committeeGapResolveInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_gap_resolve',
    {
      p_society_id: societyId,
      p_gap_id: values.gapId,
      p_resolution_kind: values.resolutionKind,
      p_resolution_note: values.resolutionNote,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    statusResultSchema,
    'The gap changed. Refresh before resolving it.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function reassignCommitteeGap(input: unknown, requestId: string) {
  const values = parseModuleInput(committeeGapReassignInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  const result = await callModuleRpc(
    context,
    'committee_gap_reassign',
    {
      p_society_id: societyId,
      p_gap_id: values.gapId,
      p_owner_membership_id: values.ownerMembershipId,
      p_reason: values.reason,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({
      gap_id: z.uuid(),
      owner_membership_id: z.uuid(),
      version: z.number().int().positive(),
    }),
    'Choose an active admin or committee owner and explain the reassignment.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function confirmCommitteeAccess(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(committeeAccessConfirmInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:respond',
    true,
    requestId,
  );
  return callModuleRpc(
    context,
    'committee_party_confirm_access',
    {
      p_society_id: societyId,
      p_transfer_id: values.transferId,
      p_party_id: values.partyId,
      p_request_id: context.requestId,
    },
    uuidResultSchema,
    'Sign in with the incoming or continuing admin account first.',
  );
}

export async function completeCommitteeTransfer(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(committeeCompleteInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  return callModuleRpc(
    context,
    'committee_transfer_complete',
    {
      p_society_id: societyId,
      p_transfer_id: values.transferId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    statusResultSchema,
    'Every section, party and required access check must be complete.',
  );
}

export async function issueCommitteeReceipt(input: unknown, requestId: string) {
  const values = parseModuleInput(committeeReceiptIssueInputSchema, input);
  const { context, societyId } = await committeeContext(
    'committee:manage',
    true,
    requestId,
  );
  return callModuleRpc(
    context,
    'committee_transfer_receipt_issue',
    {
      p_society_id: societyId,
      p_transfer_id: values.transferId,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    uuidResultSchema,
    'Complete the current handover before issuing a receipt.',
  );
}
