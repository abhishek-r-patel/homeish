// Compare transfer parties with live Core ownership and finish the separate checklist.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '@/core/db/validated-rpc';
import { createRequestId } from '@/core/errors';
import {
  getTransferContext,
  getTransferReadContext,
} from './operation-context';
import {
  finishTransferInputSchema,
  ownershipComparisonSchema,
  ownershipReportInputSchema,
} from '../../schemas/transfers/validation';

export async function compareTransferOwnership(caseId: unknown) {
  const context = await getTransferReadContext();
  return callModuleRpc(
    context,
    'tenancy_transfer_ownership_compare',
    {
      p_society_id: context.societyId,
      p_case_id: parseModuleInput(z.uuid(), caseId),
    },
    ownershipComparisonSchema,
    'Could not compare this transfer with current Core ownership.',
  );
}

export async function recordTransferOwnershipReport(
  input: unknown,
  requestId: string = createRequestId(),
) {
  const context = await getTransferContext('tenancy:manage', true, requestId);
  const values = parseModuleInput(ownershipReportInputSchema, input);
  await callModuleRpc(
    context,
    'tenancy_transfer_record_only_report',
    {
      p_society_id: context.societyId,
      p_case_id: values.caseId,
      p_expected_version: values.expectedVersion,
      p_actual_date: values.actualDate,
      p_document_reference: values.documentReference,
      p_attestation: values.attestation,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.null(),
    'The record-only ownership report was not saved.',
  );
}

export async function finishTransferTransition(
  input: unknown,
  requestId: string,
) {
  const context = await getTransferContext('tenancy:manage', true, requestId);
  const values = parseModuleInput(finishTransferInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_transfer_finish',
    {
      p_society_id: context.societyId,
      p_case_id: values.caseId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The internal transfer checklist could not be finished.',
  );
}
