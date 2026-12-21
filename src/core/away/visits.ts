// Manage bounded caretakers and private single-use invitations for exact visits.
import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import {
  awayHelperRequestInputSchema,
  awayHelperResponseInputSchema,
  awayInvitationInputSchema,
  awayNeighbourInvitationInputSchema,
  awayNeighbourClaimInputSchema,
  awayNeighbourInvitationConfirmInputSchema,
  awayNeighbourInvitationSchema,
  awayVisitBatchInputSchema,
  awayVisitInputSchema,
  awayVisitRespondInputSchema,
  awayVisitPrivacyConfirmInputSchema,
  awayVisitRevokeInputSchema,
  awayVisitSchema,
  awayVisitCandidatesSchema,
  awayPendingRequestSchema,
} from './schemas';
import { awayContext } from './operations';

export async function getAwayVisits(unitId: string) {
  const access = await awayContext('away:own');
  return callModuleRpc(
    access.context,
    'away_visits_get',
    {
      p_society_id: access.societyId,
      p_unit_id: parseModuleInput(z.uuid(), unitId),
    },
    z.array(awayVisitSchema),
    'Could not load Away visits.',
  );
}

export async function getAwayVisitCandidates(unitId: string) {
  const access = await awayContext('away:own');
  return callModuleRpc(
    access.context,
    'away_visit_candidates_get',
    {
      p_society_id: access.societyId,
      p_unit_id: parseModuleInput(z.uuid(), unitId),
    },
    awayVisitCandidatesSchema,
    'Could not load Away visit choices.',
  );
}

export async function getAwayPendingRequests() {
  const access = await awayContext('away:own');
  return callModuleRpc(
    access.context,
    'away_pending_requests_get',
    { p_society_id: access.societyId },
    z.array(awayPendingRequestSchema),
    'Could not load pending Away replies.',
  );
}

export async function saveAwayVisit(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const visit = parseModuleInput(awayVisitInputSchema, input);
  return callModuleRpc(
    access.context,
    'away_visit_save',
    {
      p_society_id: access.societyId,
      p_schedule_id: visit.scheduleId,
      p_period_id: visit.periodId,
      p_visit_kind: visit.visitKind,
      p_target_membership_id: visit.targetMembershipId,
      p_target_staff_id: visit.targetStaffId,
      p_preapproval_id: visit.preapprovalId,
      p_starts_at: visit.startsAt,
      p_ends_at: visit.endsAt,
      p_client_request_id: visit.clientRequestId,
      p_request_id: access.context.requestId,
      p_agreement_confirmed: visit.agreementConfirmed,
    },
    z.uuid(),
    'The Away visit changed. Refresh the exact schedule.',
  );
}

export async function saveAwayVisitBatch(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const visit = parseModuleInput(awayVisitBatchInputSchema, input);
  return callModuleRpc(
    access.context,
    'away_visit_batch_save',
    {
      p_society_id: access.societyId,
      p_schedule_id: visit.scheduleId,
      p_visit_kind: visit.visitKind,
      p_target_membership_id: visit.targetMembershipId,
      p_target_staff_id: visit.targetStaffId,
      p_preapproval_id: visit.preapprovalId,
      p_windows: visit.windows,
      p_batch_client_request_id: visit.batchClientRequestId,
      p_request_id: access.context.requestId,
    },
    z.array(z.uuid()),
    'The exact Away visit set changed. Refresh the selected dates.',
  );
}

export async function respondAwayVisit(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const response = parseModuleInput(awayVisitRespondInputSchema, input);
  await callModuleRpc(
    access.context,
    'away_visit_respond',
    {
      p_society_id: access.societyId,
      p_visit_id: response.visitId,
      p_accept: response.accept,
      p_expected_version: response.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The visit reply changed.',
  );
}

export async function confirmAwayVisitPrivacy(
  input: unknown,
  requestId: string,
) {
  const access = await awayContext('away:own', requestId, true);
  const confirmation = parseModuleInput(
    awayVisitPrivacyConfirmInputSchema,
    input,
  );
  await callModuleRpc(
    access.context,
    'away_visit_privacy_confirm',
    {
      p_society_id: access.societyId,
      p_visit_id: confirmation.visitId,
      p_expected_version: confirmation.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The private neighbour confirmation changed.',
  );
}

export async function revokeAwayVisit(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const visit = parseModuleInput(awayVisitRevokeInputSchema, input);
  await callModuleRpc(
    access.context,
    'away_visit_revoke',
    {
      p_society_id: access.societyId,
      p_visit_id: visit.visitId,
      p_expected_version: visit.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The visit changed before revocation.',
  );
}

export async function issueAwayInvitation(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const invitation = parseModuleInput(awayInvitationInputSchema, input);
  return callModuleRpc(
    access.context,
    'away_invitations_issue',
    {
      p_society_id: access.societyId,
      p_visit_id: invitation.visitId,
      p_token_hash: invitation.tokenHash,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The private invitation was not issued.',
  );
}

export async function issueAwayNeighbourInvitation(
  input: unknown,
  requestId: string,
) {
  const access = await awayContext('away:own', requestId, true);
  const invitation = parseModuleInput(
    awayNeighbourInvitationInputSchema,
    input,
  );
  return callModuleRpc(
    access.context,
    'away_neighbour_invitation_issue',
    {
      p_society_id: access.societyId,
      p_schedule_id: invitation.scheduleId,
      p_period_id: invitation.periodId,
      p_starts_at: invitation.startsAt,
      p_ends_at: invitation.endsAt,
      p_token_hash: invitation.tokenHash,
      p_client_request_id: invitation.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The private neighbour invitation was not issued.',
  );
}

export async function claimAwayNeighbourInvitation(
  input: unknown,
  requestId: string,
) {
  const access = await awayContext('away:own', requestId, true);
  const claim = parseModuleInput(awayNeighbourClaimInputSchema, input);
  return callModuleRpc(
    access.context,
    'away_neighbour_invitation_claim',
    {
      p_society_id: access.societyId,
      p_token_hash: claim.tokenHash,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The private neighbour invitation cannot be claimed.',
  );
}

export async function getAwayNeighbourInvitations(unitId: string) {
  const access = await awayContext('away:own');
  return callModuleRpc(
    access.context,
    'away_neighbour_invitations_get',
    {
      p_society_id: access.societyId,
      p_unit_id: parseModuleInput(z.uuid(), unitId),
    },
    z.array(awayNeighbourInvitationSchema),
    'Could not load private neighbour invitations.',
  );
}

export async function confirmAwayNeighbourInvitation(
  input: unknown,
  requestId: string,
) {
  const access = await awayContext('away:own', requestId, true);
  const confirmation = parseModuleInput(
    awayNeighbourInvitationConfirmInputSchema,
    input,
  );
  return callModuleRpc(
    access.context,
    'away_neighbour_invitation_confirm',
    {
      p_society_id: access.societyId,
      p_invitation_id: confirmation.invitationId,
      p_expected_version: confirmation.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The signed-in neighbour or exact window changed.',
  );
}

export async function hashAwayInvitationSecret(secret: string) {
  return createHash('sha256').update(secret).digest('hex');
}

export async function claimAwayInvitation(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const parsed = parseModuleInput(
    z.object({ tokenHash: z.string().regex(/^[0-9a-f]{64}$/) }).strict(),
    input,
  );
  return callModuleRpc(
    access.context,
    'away_invitation_claim',
    {
      p_society_id: access.societyId,
      p_token_hash: parsed.tokenHash,
      p_request_id: access.context.requestId,
    },
    z
      .object({
        visitId: z.uuid(),
        unitId: z.uuid(),
        startsAt: z.iso.datetime({ offset: true }),
        endsAt: z.iso.datetime({ offset: true }),
      })
      .strict(),
    'The invitation is expired or no longer available.',
  );
}

export async function requestAwayHelperOnce(input: unknown, requestId: string) {
  const access = await awayContext('away:flag', requestId, true);
  const request = parseModuleInput(awayHelperRequestInputSchema, input);
  return callModuleRpc(
    access.context,
    'away_helper_request_once',
    {
      p_society_id: access.societyId,
      p_visit_id: request.visitId,
      p_guard_id: request.guardId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The timing-only helper request is not available.',
  );
}

export async function respondAwayHelper(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const response = parseModuleInput(awayHelperResponseInputSchema, input);
  await callModuleRpc(
    access.context,
    'away_helper_respond',
    {
      p_society_id: access.societyId,
      p_request_id_value: response.requestId,
      p_decision: response.decision,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The helper timing response has expired.',
  );
}
