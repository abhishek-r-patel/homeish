// Save meeting resolutions and link them to approved poll operations.
import 'server-only';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import { AppError, ConflictError } from '../../../core/errors';
import { createPollDraft, savePollDraft } from '../../poll/server/operations';
import {
  POLL_INSTRUCTIONS_MAX,
  POLL_TITLE_MAX,
} from '../../poll/schemas/poll-inputs';
import { meetingAdminGetSchema } from '../schemas/validation';
import {
  meetingResolutionDeleteInputSchema,
  meetingResolutionOutcomeInputSchema,
  meetingResolutionPollCreateInputSchema,
  meetingResolutionPollLinkInputSchema,
  meetingResolutionSaveInputSchema,
} from '../schemas/input-validation';
import {
  meetingDeletedResultSchema,
  meetingPollLinkResultSchema,
  meetingResolutionResultSchema,
} from '../schemas/result-validation';
import { callMeetingRpc, getContext } from './operation-support';
export async function saveMeetingResolution(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingResolutionSaveInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_resolution_save',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_resolution_id: values.resolutionId,
      p_expected_version: values.expectedVersion,
      p_resolution: values.resolution,
      p_request_id: context.requestId,
    },
    meetingResolutionResultSchema,
    'The resolution was not saved. Refresh and retry.',
  );
}

export async function deleteMeetingResolution(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingResolutionDeleteInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_resolution_delete',
    {
      p_society_id: societyId,
      p_resolution_id: values.resolutionId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    meetingDeletedResultSchema,
    'The resolution was not deleted. Refresh and retry.',
  );
}

export async function setMeetingResolutionOutcome(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingResolutionOutcomeInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_resolution_outcome_set',
    {
      p_society_id: societyId,
      p_resolution_id: values.resolutionId,
      p_expected_version: values.expectedVersion,
      p_outcome: values.outcome,
      p_votes_for: values.votesFor,
      p_votes_against: values.votesAgainst,
      p_votes_abstain: values.votesAbstain,
      p_request_id: context.requestId,
    },
    meetingResolutionResultSchema,
    'The outcome was not saved. Refresh and retry.',
  );
}

export async function linkMeetingResolutionPoll(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingResolutionPollLinkInputSchema, input);
  if (values.pollVoteId !== null && !context.enabledModules.has('poll')) {
    throw new ConflictError(
      'invalid_state',
      'Turn on Polls & Voting before linking a poll.',
    );
  }
  return callMeetingRpc(
    context,
    'meeting_resolution_poll_link',
    {
      p_society_id: societyId,
      p_resolution_id: values.resolutionId,
      p_expected_version: values.expectedVersion,
      p_poll_vote_id: values.pollVoteId,
      p_request_id: context.requestId,
    },
    meetingPollLinkResultSchema,
    'The poll link was not saved. Refresh and retry.',
  );
}

// The poll is pre-filled from the stored resolution, never from client-supplied text.
export async function createMeetingResolutionPoll(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(
    meetingResolutionPollCreateInputSchema,
    input,
  );
  if (!context.enabledModules.has('poll')) {
    throw new ConflictError(
      'invalid_state',
      'Turn on Polls & Voting before creating a poll.',
    );
  }
  const detail = await callMeetingRpc(
    context,
    'meeting_admin_get',
    { p_society_id: societyId, p_meeting_id: values.meetingId },
    meetingAdminGetSchema,
    'Could not load this meeting. Refresh and retry.',
  );
  const resolution = detail.resolutions.find(
    (item) => item.id === values.resolutionId,
  );
  if (!resolution) throw new AppError('NOT_FOUND');
  if (resolution.version !== values.expectedVersion) {
    throw new ConflictError('stale_version');
  }
  if (resolution.poll) {
    throw new ConflictError(
      'invalid_state',
      'This resolution already has a linked poll.',
    );
  }
  const poll = await createPollDraft(
    { votingType: 'public', clientRequestId: values.clientRequestId },
    requestId,
  );
  const saved = await savePollDraft(
    {
      voteId: poll.voteId,
      expectedRevision: poll.revision,
      draft: {
        title: resolution.title.slice(0, POLL_TITLE_MAX),
        instructions: resolution.body
          ? resolution.body.slice(0, POLL_INSTRUCTIONS_MAX)
          : null,
        opensAt: null,
        closesAt: null,
        selectionMode: 'single',
        selectionLimit: 1,
        tenantVotingOverride: null,
        blockIds: [],
        options: [{ label: 'For' }, { label: 'Against' }, { label: 'Abstain' }],
        offices: [],
      },
    },
    requestId,
  );
  const linked = await callMeetingRpc(
    context,
    'meeting_resolution_poll_link',
    {
      p_society_id: societyId,
      p_resolution_id: values.resolutionId,
      p_expected_version: values.expectedVersion,
      p_poll_vote_id: saved.voteId,
      p_request_id: context.requestId,
    },
    meetingPollLinkResultSchema,
    'The draft poll was created but not linked. Link it from the resolution.',
  );
  return { ...linked, pollVoteId: saved.voteId };
}
