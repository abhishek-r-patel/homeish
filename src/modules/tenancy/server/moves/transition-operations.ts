// Authorise live transition reviews, exact follow-ups and private acknowledgements.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '@/core/db/validated-rpc';
import { AppError, createRequestId } from '@/core/errors';
import { authorizeRequest } from '@/core/permissions/authorize';
import { enforceRateLimit } from '@/core/rate-limit';
import { buildRequestContext } from '@/core/tenancy/request-context';
import {
  transitionAcknowledgeInputSchema,
  transitionFollowupAssignInputSchema,
  transitionFollowupResolveInputSchema,
  transitionFollowupSchema,
  transitionReviewSchema,
  transitionTargetInputSchema,
} from '../../schemas/moves/transition-validation';

async function transitionContext(
  permission: 'tenancy:list' | 'tenancy:manage' | 'tenancy:consent',
  write: boolean,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'tenancy', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit('otherWritesUserMinute', context.userId, requestId);
  }
  return { context, societyId: context.societyId };
}

export async function getTransitionReview(input: unknown) {
  const { context, societyId } = await transitionContext('tenancy:list', false);
  const target = parseModuleInput(transitionTargetInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_transition_review_get',
    {
      p_society_id: societyId,
      p_move_id: target.moveId,
      p_case_id: target.caseId,
    },
    transitionReviewSchema,
    'Could not load the current household transition review.',
  );
}

export async function getTransitionFollowups(input: unknown) {
  const { context, societyId } = await transitionContext('tenancy:list', false);
  const target = parseModuleInput(transitionTargetInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_transition_followups_get',
    {
      p_society_id: societyId,
      p_move_id: target.moveId,
      p_case_id: target.caseId,
    },
    z.array(transitionFollowupSchema),
    'Could not load the household transition follow-ups.',
  );
}

export async function assignTransitionFollowup(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await transitionContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(transitionFollowupAssignInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_transition_followup_assign',
    {
      p_society_id: societyId,
      p_move_id: values.moveId,
      p_case_id: values.caseId,
      p_source_type: values.sourceType,
      p_source_id: values.sourceId,
      p_assigned_membership_id: values.assignedMembershipId,
      p_reason: values.reason,
      p_due_on: values.dueOn,
      p_action_id: values.actionId,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The follow-up was not assigned. Choose an active administrator and current source.',
  );
}

export async function resolveTransitionFollowup(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await transitionContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(transitionFollowupResolveInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_transition_followup_resolve',
    {
      p_society_id: societyId,
      p_action_id: values.actionId,
      p_expected_version: values.expectedVersion,
      p_outcome: values.outcome,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The follow-up outcome was not saved.',
  );
}

export async function acknowledgeTransitionItem(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(transitionAcknowledgeInputSchema, input);
  const { context, societyId } = await transitionContext(
    values.outsideReference === null ? 'tenancy:consent' : 'tenancy:manage',
    true,
    requestId,
  );
  return callModuleRpc(
    context,
    'tenancy_transition_acknowledge',
    {
      p_society_id: societyId,
      p_action_id: values.actionId,
      p_expected_version: values.expectedVersion,
      p_membership_id: values.membershipId,
      p_outside_reference: values.outsideReference,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The selected handover acknowledgement was not recorded.',
  );
}
