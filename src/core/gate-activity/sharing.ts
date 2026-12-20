// Create, list and revoke one current household's bounded history shares.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import {
  gateShareInputSchema,
  gateShareRevokeSchema,
  gateShareSchema,
  gateShareCandidateSchema,
} from './schemas';
import { gateContext } from './operations';

export async function getGateShares() {
  const access = await gateContext('gate:read');
  return callModuleRpc(
    access.context,
    'gate_activity_share_list',
    { p_society_id: access.societyId },
    z.array(gateShareSchema),
    'Could not load flat-history sharing.',
  );
}

export async function getGateShareCandidates(unitId: string) {
  const access = await gateContext('gate:read');
  return callModuleRpc(
    access.context,
    'gate_activity_share_candidates_get',
    {
      p_society_id: access.societyId,
      p_unit_id: parseModuleInput(z.uuid(), unitId),
    },
    z.array(gateShareCandidateSchema),
    'Could not load declared adult family candidates.',
  );
}

export async function createGateShare(input: unknown, requestId: string) {
  const access = await gateContext('gate:share', requestId, true);
  const share = parseModuleInput(gateShareInputSchema, input);
  return callModuleRpc(
    access.context,
    'gate_activity_share_create',
    {
      p_society_id: access.societyId,
      p_unit_id: share.unitId,
      p_recipient_membership_id: share.recipientMembershipId,
      p_starts_on: share.startsOn,
      p_ends_on: share.endsOn,
      p_client_request_id: share.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The flat-history share was not created.',
  );
}

export async function revokeGateShare(input: unknown, requestId: string) {
  const access = await gateContext('gate:share', requestId, true);
  const share = parseModuleInput(gateShareRevokeSchema, input);
  await callModuleRpc(
    access.context,
    'gate_activity_share_revoke',
    {
      p_society_id: access.societyId,
      p_share_id: share.shareId,
      p_expected_version: share.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The flat-history share changed. Refresh before revoking.',
  );
}
