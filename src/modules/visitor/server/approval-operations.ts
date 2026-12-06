// Manage Visitor pre-approvals, shares and frequent-visitor workflows.
import 'server-only';
import { ValidationError } from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import {
  frequentPreApprovalSchema,
  frequentVisitorSchema,
  preApprovalSchema,
  preApprovalShareSchema,
  uuid,
  type VisitorFrequentVisitor,
  type VisitorPreApproval,
} from '../schemas/visitor';
import { getContext, parseInput, rpc } from './service-helpers';

export async function listVisitorPreApprovals(unitId: string) {
  const { context, societyId } = await getContext('visitor:list');
  const parsedUnit = uuid.nullable().safeParse(unitId || null);
  if (!parsedUnit.success)
    throw new ValidationError({ unitId: 'Choose a unit.' });
  const approvals = await rpc<VisitorPreApproval[]>(
    context,
    'visitor_list_pre_approvals',
    { p_society_id: societyId, p_unit_id: parsedUnit.data },
    'Could not load visitor pre-approvals.',
  );
  const now = Date.now();
  return approvals.map((approval) => ({
    ...approval,
    is_expired:
      approval.status === 'active' && Date.parse(approval.valid_to) <= now,
  }));
}

export async function createVisitorPreApproval(
  input: unknown,
  requestId: string,
) {
  const { context } = await getContext('visitor:preapproval:create', true);
  const parsed = parseInput(preApprovalSchema, input);
  return rpc<VisitorPreApproval>(
    context,
    'visitor_pre_approval_create',
    {
      p_unit_id: parsed.unitId,
      p_visitor_name: parsed.visitorName,
      p_valid_from: parsed.validFrom,
      p_valid_to: parsed.validTo,
      p_vehicle_no: parsed.vehicleNo,
      p_request_id: requestId,
    },
    'Could not create the visitor pre-approval.',
  );
}

export async function recordVisitorPreApprovalShare(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'visitor:preapproval:create',
    true,
  );
  const parsed = parseInput(preApprovalShareSchema, input);
  return rpc<string>(
    context,
    'visitor_pre_approval_share_start',
    {
      p_society_id: societyId,
      p_approval_id: parsed.approvalId,
      p_channel: parsed.channel,
      p_request_id: requestId,
    },
    'Could not record the visitor pre-approval share.',
  );
}

export async function cancelVisitorPreApproval(
  approvalId: string,
  requestId: string,
) {
  const { context } = await getContext('visitor:preapproval:cancel', true);
  if (!uuid.safeParse(approvalId).success) {
    throw new ValidationError({ approvalId: 'Choose a pre-approval.' });
  }
  return rpc<void>(
    context,
    'visitor_pre_approval_cancel',
    { p_approval_id: approvalId, p_request_id: requestId },
    'Could not cancel the visitor pre-approval.',
  );
}

export async function listFrequentVisitors(
  unitId: string,
): Promise<VisitorFrequentVisitor[]> {
  const { context, societyId } = await getContext('visitor:frequent:manage');
  const parsedUnit = uuid.safeParse(unitId);
  if (!parsedUnit.success) {
    throw new ValidationError({ unitId: 'Choose a unit.' });
  }
  return rpc<VisitorFrequentVisitor[]>(
    context,
    'visitor_frequent_list',
    { p_society_id: societyId, p_unit_id: parsedUnit.data },
    'Could not load frequent visitors.',
  );
}

export async function saveFrequentVisitor(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'visitor:frequent:manage',
    true,
  );
  const parsed = parseInput(frequentVisitorSchema, input);
  return rpc<VisitorFrequentVisitor>(
    context,
    'visitor_frequent_save',
    {
      p_society_id: societyId,
      p_unit_id: parsed.unitId,
      p_visitor_name: parsed.visitorName,
      p_vehicle_no: parsed.vehicleNo,
      p_request_id: requestId,
    },
    'Could not save the frequent visitor.',
  );
}

export async function removeFrequentVisitor(
  frequentVisitorId: string,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'visitor:frequent:manage',
    true,
  );
  if (!uuid.safeParse(frequentVisitorId).success) {
    throw new ValidationError({
      frequentVisitorId: 'Choose a frequent visitor.',
    });
  }
  return rpc<void>(
    context,
    'visitor_frequent_remove',
    {
      p_society_id: societyId,
      p_frequent_visitor_id: frequentVisitorId,
      p_request_id: requestId,
    },
    'Could not remove the frequent visitor.',
  );
}

export async function preApproveFrequentVisitor(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'visitor:frequent:manage',
    true,
  );
  authorizeRequest(context, {
    moduleKey: 'visitor',
    permission: 'visitor:preapproval:create',
    write: true,
  });
  const parsed = parseInput(frequentPreApprovalSchema, input);
  return rpc<VisitorPreApproval>(
    context,
    'visitor_frequent_pre_approve',
    {
      p_society_id: societyId,
      p_frequent_visitor_id: parsed.frequentVisitorId,
      p_valid_from: parsed.validFrom,
      p_valid_to: parsed.validTo,
      p_request_id: requestId,
    },
    'Could not pre-approve the frequent visitor.',
  );
}
