// Record internal order commitments and return warning-only funding projections.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  majorWorksCommitmentEventInputSchema,
  majorWorksCommitmentsSchema,
  majorWorksOrderLinkInputSchema,
  majorWorksVariationInputSchema,
} from '../schemas/commitments';
import { contextFor } from './operation-context';

export async function getMajorWorksCommitments() {
  const { context, societyId } = await contextFor('admin_read');
  return callModuleRpc(
    context,
    'major_works_commitments_get',
    { p_society_id: societyId },
    majorWorksCommitmentsSchema,
    'Could not load project commitment evidence.',
  );
}

export async function linkMajorWorksOrder(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksOrderLinkInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_order_link',
    {
      p_society_id: societyId,
      p_project_id: value.projectId,
      p_work_order_id: value.workOrderId,
      p_client_request_id: value.clientRequestId,
      p_request_id: requestId,
    },
    z.uuid(),
    'The order could not be linked to this project.',
  );
}

export async function saveMajorWorksVariation(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksVariationInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_variation_save',
    {
      p_society_id: societyId,
      p_order_link_id: value.orderLinkId,
      p_amount_paise: value.amountPaise,
      p_event_on: value.eventOn,
      p_evidence_reference: value.evidenceReference,
      p_reason: value.reason,
      p_client_request_id: value.clientRequestId,
      p_request_id: requestId,
    },
    z.uuid(),
    'The signed variation could not be saved.',
  );
}

export async function saveMajorWorksCommitmentEvent(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksCommitmentEventInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_commitment_event_save',
    {
      p_society_id: societyId,
      p_order_link_id: value.orderLinkId,
      p_event_kind: value.eventKind,
      p_parent_event_id: value.parentEventId,
      p_amount_paise: value.amountPaise,
      p_event_on: value.eventOn,
      p_evidence_reference: value.evidenceReference,
      p_reason: value.reason,
      p_warranty_end_on: value.warrantyEndOn,
      p_obligation: value.obligation,
      p_client_request_id: value.clientRequestId,
      p_request_id: requestId,
    },
    z.uuid(),
    'The certificate, hold or warranty event could not be saved.',
  );
}
