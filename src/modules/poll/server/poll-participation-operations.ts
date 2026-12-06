// Apply representative and unit-ballot operations after regular poll checks.
import 'server-only';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import { AppError } from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { enforceRateLimit } from '../../../core/rate-limit';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import {
  pollPrivateBallotInputSchema,
  pollPublicBallotInputSchema,
  pollRepresentativeSetInputSchema,
} from '../schemas/poll-inputs';
import {
  pollBallotResultSchema,
  pollRepresentativeResultSchema,
} from '../schemas/validation';
import { callPollRpc, getPollContext } from './poll-rpc';

export async function setPollRepresentative(input: unknown, requestId: string) {
  const context = await buildRequestContext(requestId);
  const permission = context.roles.includes('admin')
    ? 'poll:manage'
    : 'poll:vote';
  authorizeRequest(context, { moduleKey: 'poll', permission, write: true });
  const values = parseModuleInput(pollRepresentativeSetInputSchema, input);
  if (!context.societyId) throw new AppError('FORBIDDEN');
  await enforceRateLimit(
    'otherWritesUserMinute',
    context.userId,
    context.requestId,
  );
  return callPollRpc(
    context,
    'poll_representative_set',
    {
      p_society_id: context.societyId,
      p_unit_id: values.unitId,
      p_membership_id: values.membershipId,
      p_expected_version: values.expectedVersion,
    },
    pollRepresentativeResultSchema,
    'The voting representative was not saved. Choose an eligible occupant and retry.',
  );
}

export async function submitPollPublicBallot(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getPollContext(
    'poll:vote',
    true,
    requestId,
  );
  const values = parseModuleInput(pollPublicBallotInputSchema, input);
  return callPollRpc(
    context,
    'poll_ballot_submit',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_unit_id: values.unitId,
      p_submission: { optionIds: values.optionIds },
    },
    pollBallotResultSchema,
    'Your ballot was not submitted. Check your selections and retry.',
  );
}

export async function submitPollPrivateBallot(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getPollContext(
    'poll:vote',
    true,
    requestId,
  );
  const values = parseModuleInput(pollPrivateBallotInputSchema, input);
  return callPollRpc(
    context,
    'poll_ballot_submit',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_unit_id: values.unitId,
      p_submission: { choices: values.choices },
    },
    pollBallotResultSchema,
    'Your ballot was not submitted. Check each office and retry.',
  );
}
