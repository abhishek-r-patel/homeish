// Enforce shared adult and owner-residence eligibility at the Core boundary.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import { AppError, createRequestId } from '../errors';
import { authorizeRequest } from '../permissions/authorize';
import { enforceRateLimit } from '../rate-limit';
import {
  adultDeclarationInputSchema,
  adultDeclarationSchema,
  householdFlatEligibilitySchema,
  ownerResidenceDecisionInputSchema,
  ownerResidenceInputSchema,
  ownerResidenceLinkSchema,
  ownerResidenceReportInputSchema,
} from '../schemas/household-eligibility';
import { buildRequestContext } from '../tenancy/request-context';

async function householdContext(
  permission: 'household:own' | 'household:residence',
  requestId = createRequestId(),
  write = false,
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

export async function getOwnAdultDeclaration() {
  const access = await householdContext('household:own');
  return callModuleRpc(
    access.context,
    'membership_adult_declaration_get',
    { p_society_id: access.societyId },
    adultDeclarationSchema,
    'Could not load the private adult declaration.',
  );
}

export async function saveAdultDeclaration(input: unknown, requestId: string) {
  const access = await householdContext('household:own', requestId, true);
  const declaration = parseModuleInput(adultDeclarationInputSchema, input);
  return callModuleRpc(
    access.context,
    'membership_adult_declaration_set',
    {
      p_society_id: access.societyId,
      p_active: declaration.active,
      p_expected_version: declaration.expectedVersion,
      p_client_request_id: declaration.clientRequestId,
      p_request_id: access.context.requestId,
    },
    adultDeclarationSchema,
    'The adult declaration changed. Refresh the latest profile state.',
  );
}

export async function getOwnOwnerResidenceLinks() {
  const access = await householdContext('household:own');
  return callModuleRpc(
    access.context,
    'owner_residence_links_get',
    { p_society_id: access.societyId, p_unit_id: null },
    z.array(ownerResidenceLinkSchema),
    'Could not load private owner-residence links.',
  );
}

export async function getUnitOwnerResidenceLinks(unitId: string) {
  const access = await householdContext('household:residence');
  return callModuleRpc(
    access.context,
    'owner_residence_links_get',
    {
      p_society_id: access.societyId,
      p_unit_id: parseModuleInput(z.uuid(), unitId),
    },
    z.array(ownerResidenceLinkSchema),
    'Could not load unit owner-residence review.',
  );
}

export async function submitOwnerResidence(input: unknown, requestId: string) {
  const access = await householdContext('household:own', requestId, true);
  const residence = parseModuleInput(ownerResidenceInputSchema, input);
  return callModuleRpc(
    access.context,
    'owner_residence_submit',
    {
      p_society_id: access.societyId,
      p_occupant_link_id: residence.occupantLinkId,
      p_proposed_state: residence.proposedState,
      p_effective_on: residence.effectiveOn,
      p_evidence_reference: residence.evidenceReference,
      p_client_request_id: residence.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The owner-residence submission was not saved.',
  );
}

export async function decideOwnerResidence(input: unknown, requestId: string) {
  const access = await householdContext('household:residence', requestId, true);
  const residence = parseModuleInput(ownerResidenceDecisionInputSchema, input);
  return callModuleRpc(
    access.context,
    'owner_residence_decide',
    {
      p_society_id: access.societyId,
      p_occupant_link_id: residence.occupantLinkId,
      p_state: residence.state,
      p_effective_on: residence.effectiveOn,
      p_evidence_reference: residence.evidenceReference,
      p_expected_version: residence.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The owner-residence decision changed. Refresh the latest Unit 360 record.',
  );
}

export async function reportOwnerResidence(input: unknown, requestId: string) {
  const access = await householdContext('household:own', requestId, true);
  const report = parseModuleInput(ownerResidenceReportInputSchema, input);
  return callModuleRpc(
    access.context,
    'owner_residence_report',
    {
      p_society_id: access.societyId,
      p_occupant_link_id: report.occupantLinkId,
      p_reason: report.reason,
      p_expected_version: report.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The residence report was not saved. Refresh the current decision.',
  );
}

export async function getHouseholdFlatEligibility(unitId: string) {
  const access = await householdContext('household:own');
  return callModuleRpc(
    access.context,
    'household_flat_eligibility_get',
    {
      p_society_id: access.societyId,
      p_unit_id: parseModuleInput(z.uuid(), unitId),
    },
    householdFlatEligibilitySchema,
    'Could not verify current flat eligibility.',
  );
}
