// Enforce module permissions, validate inputs and re-check request attachments.
import 'server-only';
import { z } from 'zod';

import {
  readServiceRequestIntakeOptions,
  readServiceRequestReport,
  readServiceRequestRoundsReport,
  readServiceRequestRoundsToday,
  readServiceRequestUnresolvedInspections,
  readServiceRequestTargets,
  serviceRequestRpc,
} from './queries';
import {
  serviceRequestEscalationRespondInputSchema,
  serviceRequestFollowUpInputSchema,
  serviceRequestHoldInputSchema,
  serviceRequestIdInputSchema,
  serviceRequestLogInputSchema,
  serviceRequestPriorityChangeInputSchema,
} from '../schemas/input-validation';
import { serviceRequestTargetsInputSchema } from '../schemas/report-validation';
import {
  serviceRequestEscalationStepSchema,
  serviceRequestSchema,
} from '../schemas/record-validation';
import { getContext, parseInput } from './service-helpers';
export async function getServiceRequestReportWorkspace() {
  const { context, societyId } = await getContext('request:report');
  const [report, rounds] = await Promise.all([
    readServiceRequestReport(context, societyId),
    readServiceRequestRoundsReport(context, societyId),
  ]);
  return { report, rounds };
}

export async function getServiceRequestTargets() {
  const { context, societyId } = await getContext('request:report');
  return readServiceRequestTargets(context, societyId);
}

export async function getServiceRequestRoundsWorkspace() {
  const { context, societyId } = await getContext('request:rounds');
  const canManage = context.roles.includes('admin');
  const canRecheck =
    context.roles.includes('admin') || context.roles.includes('hk_supervisor');
  const [today, options, summary, unresolved] = await Promise.all([
    readServiceRequestRoundsToday(context, societyId),
    readServiceRequestIntakeOptions(context, societyId),
    canManage ? readServiceRequestRoundsReport(context, societyId) : null,
    canRecheck
      ? readServiceRequestUnresolvedInspections(context, societyId)
      : [],
  ]);
  return { today, options, summary, unresolved, canManage, canRecheck };
}

export async function getServiceRequestLogOptions() {
  const { context, societyId } = await getContext('request:log');
  const [options, unitsResult] = await Promise.all([
    readServiceRequestIntakeOptions(context, societyId),
    context.db
      .from('units')
      .select('id, number')
      .eq('society_id', societyId)
      .eq('active', true)
      .order('number'),
  ]);
  if (unitsResult.error) {
    throw new Error('Could not load the society units.', {
      cause: unitsResult.error,
    });
  }
  return {
    categories: options.categories,
    units: unitsResult.data,
  };
}

export async function logServiceRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'request:log',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestLogInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_create_for_unit',
    {
      p_society_id: societyId,
      p_category_id: parsed.categoryId,
      p_location_type: parsed.locationType,
      p_unit_id: parsed.unitId,
      p_description: parsed.description,
      p_priority: parsed.priority,
      p_intake_source: parsed.intakeSource,
      p_attachments: [],
      p_client_request_id: parsed.clientRequestId,
      p_request_id: context.requestId,
    },
    serviceRequestSchema,
    { retryOnDuplicate: true },
  );
}

export async function changeServiceRequestPriority(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:priority',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestPriorityChangeInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_priority_change',
    {
      p_society_id: societyId,
      p_request_id: parsed.requestId,
      p_priority: parsed.priority,
      p_reason: parsed.reason,
      p_request_trace: context.requestId,
    },
    serviceRequestSchema,
  );
}

export async function holdServiceRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'request:hold',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestHoldInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_hold',
    {
      p_society_id: societyId,
      p_request_id: parsed.requestId,
      p_reason: parsed.reason,
      p_request_trace: context.requestId,
    },
    serviceRequestSchema,
  );
}

export async function releaseServiceRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'request:hold',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestIdInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_release',
    {
      p_society_id: societyId,
      p_request_id: parsed.requestId,
      p_request_trace: context.requestId,
    },
    serviceRequestSchema,
  );
}

export async function setServiceRequestFollowUp(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:hold',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestFollowUpInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_feedback_follow_up_set',
    {
      p_society_id: societyId,
      p_request_id: parsed.requestId,
      p_follow_up: parsed.followUp,
      p_request_trace: context.requestId,
    },
    serviceRequestSchema,
  );
}

export async function saveServiceRequestTargets(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:categories:manage',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestTargetsInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_category_targets_save',
    {
      p_society_id: societyId,
      p_category_id: parsed.categoryId,
      p_critical: parsed.targets?.critical ?? null,
      p_high: parsed.targets?.high ?? null,
      p_medium: parsed.targets?.medium ?? null,
      p_low: parsed.targets?.low ?? null,
      p_request_id: context.requestId,
    },
    z.object({ category_id: z.uuid() }),
  );
}

export async function respondToServiceRequestEscalation(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:escalation:respond',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestEscalationRespondInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_escalation_respond',
    {
      p_society_id: societyId,
      p_request_id: parsed.requestId,
      p_level: parsed.level,
      p_response_status: parsed.responseStatus,
      p_note: parsed.note,
      p_request_trace: context.requestId,
    },
    serviceRequestEscalationStepSchema.pick({
      level: true,
      response_status: true,
    }),
  );
}
