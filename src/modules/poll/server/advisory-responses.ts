// Save, publish and read optional advisory responses for completed public polls.
import 'server-only';
import {
  pollAdvisoryPublishInputSchema,
  pollAdvisorySaveInputSchema,
  pollVoteInputSchema,
} from '../schemas/poll-inputs';
import { pollAdvisoryResponseSchema } from '../schemas/validation';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import { callPollRpc, getPollContext } from './poll-rpc';
import { AppError, createRequestId } from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import { hasPermission } from '../../../core/permissions';

export async function getPollAdvisoryResponse(voteId: unknown) {
  const values = parseModuleInput(pollVoteInputSchema, { voteId });
  const context = await buildRequestContext(createRequestId());
  authorizeRequest(context, {
    moduleKey: 'poll',
    permission: context.roles.some(
      (role) => role === 'admin' || role === 'committee',
    )
      ? 'poll:list'
      : 'poll:vote',
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return callPollRpc(
    context,
    'poll_advisory_response_get',
    { p_society_id: context.societyId, p_vote_id: values.voteId },
    pollAdvisoryResponseSchema,
    'Could not load the poll response. Refresh and retry.',
  );
}

export async function getManagerPollAdvisoryResponse(voteId: unknown) {
  const values = parseModuleInput(pollVoteInputSchema, { voteId });
  const { context, societyId } = await getPollContext(
    'poll:advisory_response:draft',
  );
  const response = await callPollRpc(
    context,
    'poll_advisory_response_manager_get',
    { p_society_id: societyId, p_vote_id: values.voteId },
    pollAdvisoryResponseSchema,
    'Could not load the advisory response. Refresh and retry.',
  );
  return {
    response,
    canPublish: hasPermission(
      context.roles,
      'poll',
      'poll:advisory_response:publish',
    ),
  };
}

export async function savePollAdvisoryResponse(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(pollAdvisorySaveInputSchema, input);
  const { context, societyId } = await getPollContext(
    'poll:advisory_response:draft',
    true,
    requestId,
  );
  return callPollRpc(
    context,
    'poll_advisory_response_save',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_text: values.text,
      p_expected_updated_at: values.expectedUpdatedAt,
      p_request_trace: context.requestId,
    },
    pollAdvisoryResponseSchema,
    'The advisory draft was not saved. Refresh and retry.',
  );
}

export async function publishPollAdvisoryResponse(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(pollAdvisoryPublishInputSchema, input);
  const { context, societyId } = await getPollContext(
    'poll:advisory_response:publish',
    true,
    requestId,
  );
  return callPollRpc(
    context,
    'poll_advisory_response_publish',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_expected_updated_at: values.expectedUpdatedAt,
      p_request_trace: context.requestId,
    },
    pollAdvisoryResponseSchema,
    'The advisory response was not published. Refresh and retry.',
  );
}

export async function withdrawPollAdvisoryResponse(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(pollAdvisoryPublishInputSchema, input);
  const { context, societyId } = await getPollContext(
    'poll:advisory_response:publish',
    true,
    requestId,
  );
  return callPollRpc(
    context,
    'poll_advisory_response_withdraw',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_expected_updated_at: values.expectedUpdatedAt,
      p_request_trace: context.requestId,
    },
    pollAdvisoryResponseSchema,
    'The advisory response was not withdrawn. Refresh and retry.',
  );
}
