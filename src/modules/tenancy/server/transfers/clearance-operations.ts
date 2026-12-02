// Draft, approve, consent to and read conditional-clearance handovers.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../../core/db/validated-rpc';
import { hasPermission } from '../../../../core/permissions';
import { authorizeRequest } from '../../../../core/permissions/authorize';
import { createRequestId } from '../../../../core/errors';
import { buildRequestContext } from '../../../../core/tenancy/request-context';
import {
  clearanceConsentInputSchema,
  clearanceFileInputSchema,
  clearanceHandoverActionInputSchema,
  clearanceHandoverDetailSchema,
  clearanceHandoverDraftInputSchema,
  clearanceHandoverPageSchema,
  clearanceTargetInputSchema,
} from '../../schemas/transfers/validation';
import {
  getTransferContext,
  getTransferReadContext,
} from './operation-context';

export async function draftClearanceHandover(
  input: unknown,
  requestId: string,
) {
  const requestContext = await getTransferContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(clearanceHandoverDraftInputSchema, input);
  return callModuleRpc(
    requestContext,
    'tenancy_clearance_handover_draft',
    {
      p_society_id: requestContext.societyId,
      p_move_id: values.moveId,
      p_case_id: values.caseId,
      p_responsible_party_id: values.responsibleTransferPartyId,
      p_responsible_membership_id: values.responsibleMembershipId,
      p_responsible_role: values.responsibleRole,
      p_admin_note: values.adminNote,
      p_client_request_id: values.clientRequestId,
      p_request_id: requestContext.requestId,
    },
    z.uuid(),
    'The conditional handover was not drafted. Recheck dues and choose an eligible party.',
  );
}

export async function approveClearanceHandover(
  input: unknown,
  requestId: string,
) {
  const requestContext = await getTransferContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(clearanceHandoverActionInputSchema, input);
  return callModuleRpc(
    requestContext,
    'tenancy_clearance_handover_approve',
    {
      p_society_id: requestContext.societyId,
      p_handover_id: values.handoverId,
      p_expected_version: values.expectedVersion,
      p_approval_reference: values.approvalReference ?? null,
      p_request_id: requestContext.requestId,
    },
    z.null(),
    'The handover was not approved. Complete the configured evidence and recheck dues.',
  );
}

export async function consentClearanceHandover(
  input: unknown,
  requestId: string,
) {
  const requestContext = await getTransferContext(
    'tenancy:consent',
    true,
    requestId,
  );
  const values = parseModuleInput(clearanceConsentInputSchema, input);
  return callModuleRpc(
    requestContext,
    'tenancy_clearance_handover_consent',
    {
      p_society_id: requestContext.societyId,
      p_handover_id: values.handoverId,
      p_expected_version: values.expectedVersion,
      p_request_id: requestContext.requestId,
    },
    z.uuid(),
    'Your handover consent was not recorded. Refresh the exact handover and retry.',
  );
}

export async function attachClearanceFile(input: unknown, requestId: string) {
  const requestContext = await getTransferContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(clearanceFileInputSchema, input);
  return callModuleRpc(
    requestContext,
    'tenancy_clearance_file_attach',
    {
      p_society_id: requestContext.societyId,
      p_handover_id: values.handoverId,
      p_covered_party_id: values.coveredTransferPartyId,
      p_covered_membership_id: values.coveredMembershipId,
      p_path: values.path,
      p_expected_version: values.expectedVersion,
      p_request_id: requestContext.requestId,
    },
    z.uuid(),
    'The agreement was not attached. Use the current draft handover and retry the private upload.',
  );
}

export async function listClearanceHandovers(input: unknown) {
  const requestContext = await getTransferReadContext();
  const values = parseModuleInput(
    clearanceTargetInputSchema.extend({
      limit: z.number().int().min(1).max(100).default(25),
      offset: z.number().int().nonnegative().default(0),
    }),
    input,
  );
  return callModuleRpc(
    requestContext,
    'tenancy_clearance_handovers_page',
    {
      p_society_id: requestContext.societyId,
      p_move_id: values.moveId,
      p_case_id: values.caseId,
      p_limit: values.limit,
      p_offset: values.offset,
    },
    clearanceHandoverPageSchema,
    'Could not load clearance handovers. Refresh and retry.',
  );
}

export async function getClearanceHandover(handoverId: unknown) {
  const requestContext = await buildRequestContext(createRequestId());
  authorizeRequest(requestContext, {
    moduleKey: 'tenancy',
    permission: hasPermission(requestContext.roles, 'tenancy', 'tenancy:files')
      ? 'tenancy:files'
      : 'tenancy:consent',
  });
  const id = parseModuleInput(z.uuid(), handoverId);
  return callModuleRpc(
    requestContext,
    'tenancy_clearance_handover_get',
    {
      p_society_id: requestContext.societyId,
      p_handover_id: id,
    },
    clearanceHandoverDetailSchema,
    'Could not load the handover. Refresh and retry.',
  );
}
