// Create, list and revoke one current household's bounded history shares.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import {
  gateShareInputSchema,
  gateShareRevokeSchema,
  gateShareSchema,
  gateShareCandidateSchema,
  gateDelegationInputSchema,
  gateDelegationSchema,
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

export async function getGateDelegations() {
  const access = await gateContext('gate:read');
  return callModuleRpc(
    access.context,
    'gate_activity_delegations_list',
    { p_society_id: access.societyId },
    z.array(gateDelegationSchema),
    'Could not load gate-history delegation.',
  );
}

export async function getGateDelegationCandidates(unitId: string) {
  const access = await gateContext('gate:read');
  return callModuleRpc(
    access.context,
    'gate_activity_delegation_candidates_get',
    {
      p_society_id: access.societyId,
      p_unit_id: parseModuleInput(z.uuid(), unitId),
    },
    z.array(gateShareCandidateSchema),
    'Could not load verified off-site owners for delegation.',
  );
}

export async function saveGateDelegation(input: unknown, requestId: string) {
  const access = await gateContext('gate:share', requestId, true);
  const delegation = parseModuleInput(gateDelegationInputSchema, input);
  return callModuleRpc(
    access.context,
    'gate_activity_delegation_save',
    {
      p_society_id: access.societyId,
      p_unit_id: delegation.unitId,
      p_owner_membership_id: delegation.ownerMembershipId,
      p_active: delegation.active,
      p_expected_version: delegation.expectedVersion,
      p_client_request_id: delegation.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The flat-history delegation changed. Refresh the latest authority.',
  );
}
