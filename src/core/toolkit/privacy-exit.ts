// Authorise storage holds, privacy cases and society-copy exit operations.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import { AppError, createRequestId } from '../errors';
import { authorizeRequest } from '../permissions/authorize';
import { enforceRateLimit } from '../rate-limit';
import { buildRequestContext } from '../tenancy/request-context';
import {
  contactConsentInputSchema,
  exitDrillInputSchema,
  exitInventoryInputSchema,
  exitInventorySchema,
  exitCustodianReplaceInputSchema,
  exitReceiptInputSchema,
  exitReleaseInputSchema,
  exitReleaseRevokeInputSchema,
  exitRequestInputSchema,
  exitRequestsSchema,
  exitReleaseSchema,
  exitReleaseListSchema,
  preservationHoldExtendInputSchema,
  preservationHoldInputSchema,
  preservationHoldSchema,
  privacyCaseAssignInputSchema,
  privacyCaseDecisionInputSchema,
  privacyCaseInputSchema,
  privacyCaseNominateInputSchema,
  privacyNominationResponseInputSchema,
  privacyWorkspaceSchema,
  storageSummarySchema,
} from '../schemas/privacy-exit';

async function societyContext(
  permission: string,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'core', permission, write });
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

export async function getSocietyStorageSummary() {
  const access = await societyContext('storage:read');
  return callModuleRpc(
    access.context,
    'storage_summary_get',
    { p_society_id: access.societyId },
    storageSummarySchema,
    'Could not load society storage totals.',
  );
}

export async function getPreservationHolds() {
  const access = await societyContext('privacy:manage');
  return callModuleRpc(
    access.context,
    'preservation_holds_get',
    { p_society_id: access.societyId },
    z.array(preservationHoldSchema),
    'Could not load preservation holds.',
  );
}

export async function createPreservationHold(
  input: unknown,
  requestId: string,
) {
  const access = await societyContext('privacy:manage', true, requestId);
  const hold = parseModuleInput(preservationHoldInputSchema, input);
  return callModuleRpc(
    access.context,
    'preservation_hold_create',
    {
      p_society_id: access.societyId,
      p_source_kind: hold.sourceKind,
      p_source_id: hold.sourceId,
      p_reason: hold.reason,
      p_ends_on: hold.endsOn,
      p_client_request_id: hold.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The hold was not saved. Choose one eligible record and an end date within 90 days.',
  );
}

export async function extendPreservationHold(
  input: unknown,
  requestId: string,
) {
  const access = await societyContext('privacy:manage', true, requestId);
  const hold = parseModuleInput(preservationHoldExtendInputSchema, input);
  await callModuleRpc(
    access.context,
    'preservation_hold_extend',
    {
      p_society_id: access.societyId,
      p_hold_id: hold.holdId,
      p_new_end_date: hold.newEndDate,
      p_reason: hold.reason,
      p_expected_version: hold.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The hold was not extended. One extension and 180 cumulative days are the limit.',
  );
}

export async function getPrivacyWorkspace() {
  const access = await societyContext('privacy:manage');
  return callModuleRpc(
    access.context,
    'privacy_cases_get',
    { p_society_id: access.societyId },
    privacyWorkspaceSchema,
    'Could not load private cases.',
  );
}

export async function getOwnPrivacyWorkspace() {
  const context = await buildRequestContext(createRequestId());
  authorizeRequest(context, { moduleKey: 'core', permission: 'privacy:own' });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return callModuleRpc(
    context,
    'privacy_cases_get',
    { p_society_id: context.societyId },
    privacyWorkspaceSchema,
    'Could not load your privacy cases.',
  );
}

export async function openPrivacyCase(input: unknown, requestId: string) {
  const access = await societyContext('privacy:own', true, requestId);
  const privacyCase = parseModuleInput(privacyCaseInputSchema, input);
  return callModuleRpc(
    access.context,
    'privacy_case_open',
    {
      p_society_id: access.societyId,
      p_case_kind: privacyCase.caseKind,
      p_subject_type: privacyCase.subjectType,
      p_reason_category: privacyCase.reasonCategory,
      p_narrative: privacyCase.narrative,
      p_scope: privacyCase.scope,
      p_client_request_id: privacyCase.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The privacy request was not opened. Recheck the scope and active society.',
  );
}

export async function assignPrivacyCase(input: unknown, requestId: string) {
  const access = await societyContext('privacy:manage', true, requestId);
  const assignment = parseModuleInput(privacyCaseAssignInputSchema, input);
  return callModuleRpc(
    access.context,
    'privacy_case_assign',
    {
      p_society_id: access.societyId,
      p_case_id: assignment.caseId,
      p_reviewer_id: assignment.reviewerId,
      p_expected_version: assignment.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.number().int().positive(),
    'The reviewer was not assigned. Choose a different active admin.',
  );
}

export async function nominatePrivacyReviewer(
  input: unknown,
  requestId: string,
) {
  const access = await societyContext('privacy:own', true, requestId);
  const nomination = parseModuleInput(privacyCaseNominateInputSchema, input);
  return callModuleRpc(
    access.context,
    'privacy_case_nominate',
    {
      p_society_id: access.societyId,
      p_case_id: nomination.caseId,
      p_nominee_membership_id: nomination.nomineeMembershipId,
      p_client_request_id: nomination.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The reviewer nomination was not opened. Choose a current non-conflicted committee member.',
  );
}

export async function respondPrivacyNomination(
  input: unknown,
  requestId: string,
) {
  const access = await societyContext('privacy:manage', true, requestId);
  const response = parseModuleInput(
    privacyNominationResponseInputSchema,
    input,
  );
  await callModuleRpc(
    access.context,
    'privacy_case_nomination_respond',
    {
      p_society_id: access.societyId,
      p_nomination_id: response.nominationId,
      p_accept: response.accept,
      p_expected_version: response.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The nomination changed or your committee role is no longer active.',
  );
}

export async function decidePrivacyCase(input: unknown, requestId: string) {
  const access = await societyContext('privacy:manage', true, requestId);
  const decision = parseModuleInput(privacyCaseDecisionInputSchema, input);
  await callModuleRpc(
    access.context,
    'privacy_case_decide',
    {
      p_society_id: access.societyId,
      p_case_id: decision.caseId,
      p_outcome: decision.outcome,
      p_resolution: decision.resolution,
      p_expected_version: decision.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The private case decision was not saved. Reviewer authority may have changed.',
  );
}

export async function getExitRequests() {
  const access = await societyContext('exit:manage');
  return callModuleRpc(
    access.context,
    'exit_requests_get',
    { p_society_id: access.societyId },
    exitRequestsSchema,
    'Could not load society-copy requests.',
  );
}

export async function getOwnExitRequests() {
  const access = await societyContext('privacy:own');
  return callModuleRpc(
    access.context,
    'exit_requests_get',
    { p_society_id: access.societyId },
    exitRequestsSchema,
    'Could not load society-copy consent requests.',
  );
}

export async function saveExitRequest(input: unknown, requestId: string) {
  const access = await societyContext('exit:manage', true, requestId);
  const exitRequest = parseModuleInput(exitRequestInputSchema, input);
  return callModuleRpc(
    access.context,
    'exit_request_save',
    {
      p_society_id: access.societyId,
      p_request_id: exitRequest.requestId,
      p_recipient_name: exitRequest.recipientName,
      p_destination: exitRequest.destination,
      p_scope: exitRequest.scope,
      p_cutoff_on: exitRequest.cutoffOn,
      p_authority_reference: exitRequest.authorityReference,
      p_expected_version: exitRequest.expectedVersion,
      p_client_request_id: exitRequest.clientRequestId,
      p_request_trace: access.context.requestId,
    },
    z.uuid(),
    'The society-copy authority was not saved. Reconfirm identity, destination, scope and cutoff.',
  );
}

export async function saveExitContactConsent(
  input: unknown,
  requestId: string,
) {
  const access = await societyContext('privacy:own', true, requestId);
  const consent = parseModuleInput(contactConsentInputSchema, input);
  return callModuleRpc(
    access.context,
    'exit_contact_consent_set',
    {
      p_society_id: access.societyId,
      p_exit_request_id: consent.exitRequestId,
      p_membership_id: consent.membershipId,
      p_name: consent.name,
      p_unit: consent.unit,
      p_phone: consent.phone,
      p_email: consent.email,
      p_active: consent.active,
      p_client_request_id: consent.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'Contact consent was not saved. Directory sharing is not a substitute.',
  );
}

export async function prepareExitInventory(input: unknown, requestId: string) {
  const access = await societyContext('exit:manage', true, requestId);
  const inventory = parseModuleInput(exitInventoryInputSchema, input);
  return callModuleRpc(
    access.context,
    'exit_inventory_prepare',
    {
      p_society_id: access.societyId,
      p_exit_request_id: inventory.requestId,
      p_items: inventory.items.map((item) => ({
        ...item,
        inclusionState: item.inclusionState,
      })),
      p_request_id: access.context.requestId,
    },
    z
      .object({
        saved: z.number().int().nonnegative(),
        ready: z.number().int().nonnegative(),
        missing: z.number().int().nonnegative(),
        excluded: z.number().int().nonnegative(),
        state: z.enum(['prepared', 'incomplete']),
      })
      .strict(),
    'The inventory was not saved. Missing and excluded files need explicit reasons.',
  );
}

export async function getExitInventory(requestId: string) {
  const access = await societyContext('exit:manage');
  return callModuleRpc(
    access.context,
    'exit_inventory_get',
    {
      p_society_id: access.societyId,
      p_exit_request_id: parseModuleInput(z.object({ requestId: z.uuid() }), {
        requestId,
      }).requestId,
    },
    exitInventorySchema,
    'Could not load the checked source inventory.',
  );
}

export async function recheckExitInventory(input: unknown, requestId: string) {
  const access = await societyContext('exit:manage', true, requestId);
  const checked = parseModuleInput(
    z.object({
      requestId: z.uuid(),
      checked: z
        .array(
          z.object({
            itemId: z.uuid(),
            sourceVersion: z.string(),
            checksum: z.string(),
            inclusionState: z.enum(['ready', 'missing', 'excluded']),
          }),
        )
        .max(500),
    }),
    input,
  );
  return callModuleRpc(
    access.context,
    'exit_inventory_recheck',
    {
      p_society_id: access.societyId,
      p_exit_request_id: checked.requestId,
      p_checked: checked.checked,
      p_request_id: access.context.requestId,
    },
    z
      .object({
        checked: z.number().int().nonnegative(),
        failures: z.number().int().nonnegative(),
        complete: z.boolean(),
      })
      .strict(),
    'The inventory could not be rechecked. Refresh it before retrying the release.',
  );
}

export async function createExitRelease(input: unknown, requestId: string) {
  const access = await societyContext('exit:manage', true, requestId);
  const release = parseModuleInput(exitReleaseInputSchema, input);
  return callModuleRpc(
    access.context,
    'exit_release_create',
    {
      p_society_id: access.societyId,
      p_exit_request_id: release.requestId,
      p_destination_confirmed: release.destinationConfirmed,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The private release was not created. Verify all ready items and the protected destination.',
  );
}

export async function revokeExitRelease(input: unknown, requestId: string) {
  const access = await societyContext('exit:manage', true, requestId);
  const release = parseModuleInput(exitReleaseRevokeInputSchema, input);
  await callModuleRpc(
    access.context,
    'exit_release_revoke',
    {
      p_society_id: access.societyId,
      p_release_id: release.releaseId,
      p_reason: release.reason,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The release was not revoked. Refresh the latest authority.',
  );
}

export async function replaceExitCustodian(input: unknown, requestId: string) {
  const access = await societyContext('exit:manage', true, requestId);
  const replacement = parseModuleInput(exitCustodianReplaceInputSchema, input);
  await callModuleRpc(
    access.context,
    'exit_request_custodian_replace',
    {
      p_society_id: access.societyId,
      p_exit_request_id: replacement.requestId,
      p_authority_reference: replacement.authorityReference,
      p_expected_version: replacement.expectedVersion,
      p_reason: replacement.reason,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'Custodian authority did not change. Refresh the latest request before retrying.',
  );
}

export async function recordExitReceipt(input: unknown, requestId: string) {
  const access = await societyContext('exit:manage', true, requestId);
  const receipt = parseModuleInput(exitReceiptInputSchema, input);
  return callModuleRpc(
    access.context,
    'exit_receipt_record',
    {
      p_society_id: access.societyId,
      p_release_id: receipt.releaseId,
      p_outcome: receipt.outcome,
      p_checksum_matches: receipt.checksumMatches,
      p_acknowledgement: receipt.acknowledgement,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The receipt was not recorded. Verify every part and checksum first.',
  );
}

export async function getExitRelease(input: unknown) {
  const releaseId = parseModuleInput(
    z.object({ releaseId: z.uuid() }),
    input,
  ).releaseId;
  const access = await societyContext('exit:manage');
  return callModuleRpc(
    access.context,
    'exit_release_get',
    {
      p_society_id: access.societyId,
      p_release_id: releaseId,
    },
    exitReleaseSchema,
    'The private release is not available.',
  );
}

export async function getExitReleases() {
  const access = await societyContext('exit:manage');
  return callModuleRpc(
    access.context,
    'exit_releases_list',
    { p_society_id: access.societyId },
    exitReleaseListSchema,
    'Could not load society-copy releases.',
  );
}

export async function recordExitDrill(input: unknown, requestId: string) {
  const access = await societyContext('exit:manage', true, requestId);
  const drill = parseModuleInput(exitDrillInputSchema, input);
  return callModuleRpc(
    access.context,
    'exit_drill_record',
    {
      p_society_id: access.societyId,
      p_trigger_kind: drill.triggerKind,
      p_synthetic_item_count: drill.syntheticItemCount,
      p_synthetic_original_bytes: drill.syntheticOriginalBytes,
      p_synthetic_saved_bytes: drill.syntheticSavedBytes,
      p_outcome: drill.outcome,
      p_discrepancy: drill.discrepancy,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The synthetic drill was not recorded.',
  );
}

export async function getDeveloperStorageSummary(
  societyId: string | null = null,
) {
  const context = await buildRequestContext(createRequestId());
  authorizeRequest(context, { developer: true, requireRecentMfa: true });
  return callModuleRpc(
    context,
    'storage_summary_get',
    { p_society_id: societyId },
    storageSummarySchema,
    'Could not load deployment storage totals.',
  );
}

export async function setDeveloperStorageCapacity(
  input: unknown,
  requestId: string,
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { developer: true, requireRecentMfa: true });
  const capacity = parseModuleInput(
    z.object({
      capacityBytes: z.number().int().positive(),
      reviewedOn: z.iso.date(),
    }),
    input,
  );
  return callModuleRpc(
    context,
    'storage_capacity_set',
    {
      p_capacity_bytes: capacity.capacityBytes,
      p_reviewed_on: capacity.reviewedOn,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The declared storage capacity was not saved.',
  );
}
