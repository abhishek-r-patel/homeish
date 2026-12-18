// Enforce module permissions, validate inputs and re-check request attachments.
import 'server-only';

import { serviceRequestRpc } from './queries';
import {
  serviceRequestInspectionPointInputSchema,
  serviceRequestInspectionPointSchema,
  serviceRequestRecheckInputSchema,
  serviceRequestRecheckSchema,
  serviceRequestRoundCheckInputSchema,
  serviceRequestRoundCheckSchema,
} from '../schemas/report-validation';
import { getContext, parseInput } from './service-helpers';
export async function saveServiceRequestInspectionPoint(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:rounds:manage',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestInspectionPointInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_inspection_point_save_p71',
    {
      p_society_id: societyId,
      p_point_id: parsed.id,
      p_name: parsed.name,
      p_location_note: parsed.locationNote,
      p_sort_order: parsed.sortOrder,
      p_active: parsed.active,
      p_area_id: parsed.areaId,
      p_expected_time: parsed.expectedTime,
      p_self_recheck_allowed: parsed.selfRecheckAllowed,
      p_expected_version: parsed.expectedVersion,
      p_request_id: context.requestId,
    },
    serviceRequestInspectionPointSchema,
  );
}

export async function recordServiceRequestRoundCheck(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:rounds',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestRoundCheckInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_round_check_record_p71',
    {
      p_society_id: societyId,
      p_point_id: parsed.pointId,
      p_result: parsed.result,
      p_note: parsed.note,
      p_action: parsed.action,
      p_category_id: parsed.categoryId,
      p_priority: parsed.priority,
      p_link_request_id: parsed.linkRequestId,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: context.requestId,
      p_issue_action: parsed.issueAction,
      p_root_issue_id: parsed.rootIssueId,
    },
    serviceRequestRoundCheckSchema,
  );
}

export async function recordServiceRequestInspectionRecheck(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:recheck',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestRecheckInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_round_recheck_record',
    {
      p_society_id: societyId,
      p_issue_id: parsed.issueId,
      p_recheck_id: parsed.recheckId,
      p_result: parsed.result,
      p_fixer_description: parsed.fixerDescription,
      p_reason: parsed.reason,
      p_independence_confirmed: parsed.independenceConfirmed,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: context.requestId,
    },
    serviceRequestRecheckSchema,
  );
}
