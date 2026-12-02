// Save and review official notice plans and committee planning proposals.
import 'server-only';
import { noticeRpc } from './queries';
import { getContext, parseInput } from './operation-context';
import {
  noticePlanInputSchema,
  noticePlanProposalInputSchema,
  noticePlanProposalSchema,
  noticePlanReviewInputSchema,
  noticeSchema,
  type Notice,
} from '../schemas/validation';
export async function saveNoticePlan(
  input: unknown,
  requestId: string,
): Promise<Notice> {
  const { context, societyId } = await getContext(
    'notice:plan',
    true,
    requestId,
  );
  const parsed = parseInput(noticePlanInputSchema, input);
  return noticeRpc(
    context,
    'notice_plan_save',
    {
      p_society_id: societyId,
      p_notice_id: parsed.noticeId,
      p_prepared_by: parsed.preparedBy,
      p_display_location: parsed.displayLocation,
      p_priority: parsed.priority,
      p_next_action: parsed.nextAction,
      p_next_action_on: parsed.nextActionOn,
      p_request_trace: context.requestId,
    },
    noticeSchema,
  );
}

export async function proposeNoticePlan(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'notice:propose_plan',
    true,
    requestId,
  );
  const values = parseInput(noticePlanProposalInputSchema, input);
  return noticeRpc(
    context,
    'notice_plan_proposal_save',
    {
      p_society_id: societyId,
      p_notice_id: values.noticeId,
      p_values: {
        prepared_by: values.preparedBy,
        display_location: values.displayLocation,
        priority: values.priority,
        next_action: values.nextAction,
        next_action_on: values.nextActionOn,
      },
      p_client_request_id: values.clientRequestId,
      p_request_trace: context.requestId,
    },
    noticePlanProposalSchema,
    { retryOnDuplicate: true },
  );
}

export async function reviewNoticePlan(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'notice:plan',
    true,
    requestId,
  );
  const values = parseInput(noticePlanReviewInputSchema, input);
  return noticeRpc(
    context,
    'notice_plan_proposal_review',
    {
      p_society_id: societyId,
      p_proposal_id: values.proposalId,
      p_accept: values.accept,
      p_request_trace: context.requestId,
    },
    noticePlanProposalSchema,
  );
}
