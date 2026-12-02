// Enforce module permissions, validate inputs and re-check request attachments.
import 'server-only';

import { ValidationError } from '../../../core/errors';
import {
  FILE_CONTENT_TYPES,
  MAX_FILE_BYTES,
  verifyFileAttachment,
} from '../../../core/files/attachments';

import { serviceRequestRpc } from './queries';
import {
  serviceRequestAssignInputSchema,
  serviceRequestCommentInputSchema,
  serviceRequestCreateInputSchema,
  serviceRequestIdInputSchema,
  serviceRequestReasonInputSchema,
  serviceRequestRateInputSchema,
  serviceRequestStatusInputSchema,
} from '../schemas/input-validation';
import {
  serviceRequestDetailSchema,
  serviceRequestSchema,
  serviceRequestUpvoteInputSchema,
  serviceRequestUpvoteSchema,
} from '../schemas/record-validation';
import { getContext, parseInput } from './service-helpers';
export async function createServiceRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'request:create',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestCreateInputSchema, input);
  if (parsed.attachments.length > 3) {
    throw new ValidationError({
      attachments: 'A request can include at most three photos.',
    });
  }
  const attachments = await Promise.all(
    parsed.attachments.map(async ({ path }) => {
      const ownerPath = `${societyId}/${context.userId}/requests/${parsed.clientRequestId}`;
      const file = await verifyFileAttachment(context, {
        bucket: 'request-files',
        contentTypes: FILE_CONTENT_TYPES.filter(
          (type) => type === 'image/jpeg' || type === 'image/png',
        ),
        maxBytes: MAX_FILE_BYTES,
        ownerPath,
        path,
        societyId,
      });
      return {
        path,
        content_type: file.contentType,
        size_bytes: file.sizeBytes,
      };
    }),
  );
  return serviceRequestRpc(
    context,
    'request_create',
    {
      p_society_id: societyId,
      p_category_id: parsed.categoryId,
      p_location_type: parsed.locationType,
      p_unit_id: parsed.unitId,
      p_description: parsed.description,
      p_priority: parsed.priority,
      p_attachments: attachments,
      p_client_request_id: parsed.clientRequestId,
      p_request_id: context.requestId,
    },
    serviceRequestSchema,
    { retryOnDuplicate: true },
  );
}

export async function assignServiceRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'request:assign',
    true,
    requestId,
  );
  const assignment = parseInput(serviceRequestAssignInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_assign',
    {
      p_society_id: societyId,
      p_request_id: assignment.requestId,
      p_membership_id: assignment.membershipId,
      p_vendor_name: assignment.vendorName,
      p_vendor_phone: assignment.vendorPhone,
      p_note: assignment.note,
      p_request_trace: context.requestId,
      p_vendor_id: assignment.vendorId ?? null,
    },
    serviceRequestSchema,
  );
}

export async function updateServiceRequestStatus(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:update',
    true,
    requestId,
  );
  const update = parseInput(serviceRequestStatusInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_update_status',
    {
      p_society_id: societyId,
      p_request_id: update.requestId,
      p_status: update.status,
      p_request_trace: context.requestId,
    },
    serviceRequestSchema,
  );
}

export async function rejectServiceRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'request:reject',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestReasonInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_reject',
    {
      p_society_id: societyId,
      p_request_id: parsed.requestId,
      p_reason: parsed.reason,
      p_request_trace: context.requestId,
    },
    serviceRequestSchema,
  );
}

export async function confirmServiceRequestClose(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:close',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestIdInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_confirm_close',
    {
      p_society_id: societyId,
      p_request_id: parsed.requestId,
      p_request_trace: context.requestId,
    },
    serviceRequestSchema,
  );
}

export async function reopenServiceRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'request:close',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestReasonInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_reopen',
    {
      p_society_id: societyId,
      p_request_id: parsed.requestId,
      p_reason: parsed.reason,
      p_request_trace: context.requestId,
    },
    serviceRequestSchema,
  );
}

export async function rateServiceRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'request:rate',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestRateInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_rate',
    {
      p_society_id: societyId,
      p_request_id: parsed.requestId,
      p_rating: parsed.rating,
      p_comment: parsed.comment,
      p_request_trace: context.requestId,
      p_quality: parsed.quality ?? null,
      p_speed: parsed.speed ?? null,
      p_behaviour: parsed.behaviour ?? null,
    },
    serviceRequestSchema,
  );
}

export async function addServiceRequestComment(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:comment',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestCommentInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_add_comment',
    {
      p_society_id: societyId,
      p_request_id: parsed.requestId,
      p_body: parsed.body,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: context.requestId,
    },
    serviceRequestDetailSchema.shape.comments.element,
  );
}

export async function setServiceRequestUpvote(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'request:upvote',
    true,
    requestId,
  );
  const parsed = parseInput(serviceRequestUpvoteInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_upvote_set',
    {
      p_society_id: societyId,
      p_request_id: parsed.requestId,
      p_upvoted: parsed.upvoted,
      p_request_trace: context.requestId,
    },
    serviceRequestUpvoteSchema,
  );
}
