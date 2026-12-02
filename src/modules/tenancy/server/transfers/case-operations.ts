// Save, read and decide same-society transfer cases and dues warnings.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../../core/db/validated-rpc';
import {
  advanceTransferCaseInputSchema,
  clearanceAcknowledgementInputSchema,
  clearanceAcknowledgementSchema,
  clearanceDuesSchema,
  clearanceTargetInputSchema,
  transferCaseDetailSchema,
  transferCaseInputSchema,
  transferCasesPageSchema,
  transferDecisionInputSchema,
  transferStageSchema,
} from '../../schemas/transfers/validation';
import {
  getTransferContext,
  getTransferReadContext,
} from './operation-context';

export async function acknowledgeClearanceWarning(
  input: unknown,
  requestId: string,
) {
  const requestContext = await getTransferContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(clearanceAcknowledgementInputSchema, input);
  return callModuleRpc(
    requestContext,
    'tenancy_clearance_acknowledge',
    {
      p_society_id: requestContext.societyId,
      p_warning_text: values.warningText,
      p_client_request_id: values.clientRequestId,
      p_request_id: requestContext.requestId,
    },
    z.iso.datetime({ offset: true }),
    'The clearance warning acknowledgement was not saved.',
  );
}

export async function getClearanceAcknowledgement() {
  const requestContext = await getTransferContext('tenancy:manage');
  return callModuleRpc(
    requestContext,
    'tenancy_clearance_acknowledgement_get',
    { p_society_id: requestContext.societyId },
    clearanceAcknowledgementSchema,
    'Could not load the clearance warning acknowledgement.',
  );
}

export async function saveTransferCase(input: unknown, requestId: string) {
  const requestContext = await getTransferContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(transferCaseInputSchema, input);
  return callModuleRpc(
    requestContext,
    'tenancy_transfer_case_save',
    {
      p_society_id: requestContext.societyId,
      p_case_id: values.caseId,
      p_unit_id: values.unitId,
      p_received_on: values.receivedOn,
      p_sellers: values.sellers.map(({ membershipId }) => ({
        membership_id: membershipId,
      })),
      p_buyer: {
        name: values.buyer.name,
        membership_id: values.buyer.membershipId,
        phone: values.buyer.phone,
        email: values.buyer.email,
      },
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: requestContext.requestId,
    },
    z.uuid(),
    'The transfer case was not saved. Check the unit, active sellers, buyer and received date.',
  );
}

export async function advanceTransferCase(input: unknown, requestId: string) {
  const requestContext = await getTransferContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(advanceTransferCaseInputSchema, input);
  return callModuleRpc(
    requestContext,
    'tenancy_transfer_case_advance',
    {
      p_society_id: requestContext.societyId,
      p_case_id: values.caseId,
      p_expected_version: values.expectedVersion,
      p_next_stage: values.nextStage,
      p_reason: values.reason,
      p_request_id: requestContext.requestId,
      p_override_open_handover: values.overrideOpenHandover,
    },
    transferStageSchema,
    'The transfer stage was not saved. Refresh the case and check the required decision and dues.',
  );
}

export async function recordTransferDecision(
  input: unknown,
  requestId: string,
) {
  const requestContext = await getTransferContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(transferDecisionInputSchema, input);
  return callModuleRpc(
    requestContext,
    'tenancy_transfer_decision_record',
    {
      p_society_id: requestContext.societyId,
      p_case_id: values.caseId,
      p_decision: values.decision,
      p_resolution_reference: values.resolutionReference,
      p_resolution_date: values.resolutionDate,
      p_meeting_id: values.meetingId,
      p_conditions: values.conditions.map((condition) => ({
        ...condition,
        follow_up_on: condition.follow_up_on ?? null,
      })),
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: requestContext.requestId,
    },
    z.uuid(),
    'The committee decision was not saved. Check the resolution and conditions.',
  );
}

export async function listTransferCases(input: unknown = {}) {
  const requestContext = await getTransferReadContext();
  const values = parseModuleInput(
    z
      .object({
        stage: transferStageSchema.nullable().default(null),
        limit: z.number().int().min(1).max(100).default(25),
        offset: z.number().int().nonnegative().default(0),
      })
      .strict(),
    input,
  );
  return callModuleRpc(
    requestContext,
    'tenancy_transfer_cases_page',
    {
      p_society_id: requestContext.societyId,
      p_stage: values.stage,
      p_limit: values.limit,
      p_offset: values.offset,
    },
    transferCasesPageSchema,
    'Could not load transfer cases. Refresh and retry.',
  );
}

export async function getTransferCase(caseId: unknown) {
  const requestContext = await getTransferReadContext();
  const id = parseModuleInput(z.uuid(), caseId);
  return callModuleRpc(
    requestContext,
    'tenancy_transfer_case_get',
    { p_society_id: requestContext.societyId, p_case_id: id },
    transferCaseDetailSchema,
    'Could not load the transfer case. Refresh and retry.',
  );
}

export async function checkClearanceDues(input: unknown) {
  const requestContext = await getTransferContext('tenancy:manage');
  const values = parseModuleInput(clearanceTargetInputSchema, input);
  return callModuleRpc(
    requestContext,
    'tenancy_clearance_dues_check',
    {
      p_society_id: requestContext.societyId,
      p_move_id: values.moveId,
      p_case_id: values.caseId,
    },
    clearanceDuesSchema,
    'Could not recheck authoritative dues. Retry before making a decision.',
  );
}
