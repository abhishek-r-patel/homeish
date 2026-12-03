// Apply administrator-only regular poll draft and lifecycle operations.
import 'server-only';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import { ConflictError } from '../../../core/errors';
import {
  pollDeadlineExtendInputSchema,
  pollDraftDeleteInputSchema,
  pollReasonInputSchema,
  pollScheduleInputSchema,
  pollSettingsInputSchema,
} from '../schemas/poll-inputs';
import {
  pollDeadlineExtendResultSchema,
  pollDraftDeleteResultSchema,
  pollScheduleWithdrawResultSchema,
  pollSettingsResultSchema,
  pollStateResultSchema,
} from '../schemas/validation';
import { callPollRpc, getPollContext } from './poll-rpc';

export async function deletePollDraft(input: unknown, requestId: string) {
  const { context, societyId } = await getPollContext(
    'poll:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(pollDraftDeleteInputSchema, input);
  return callPollRpc(
    context,
    'poll_draft_delete',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_expected_revision: values.expectedRevision,
    },
    pollDraftDeleteResultSchema,
    'The draft was not deleted. Refresh and retry.',
  );
}

export async function activatePoll(input: unknown, requestId: string) {
  const { context, societyId } = await getPollContext(
    'poll:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(pollDraftDeleteInputSchema, input);
  return callPollRpc(
    context,
    'poll_activate',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_expected_revision: values.expectedRevision,
    },
    pollStateResultSchema,
    'The poll could not be opened. Check readiness and retry.',
  );
}

export async function schedulePoll(input: unknown, requestId: string) {
  const { context, societyId } = await getPollContext(
    'poll:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(pollScheduleInputSchema, input);
  return callPollRpc(
    context,
    'poll_schedule',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_expected_revision: values.expectedRevision,
      p_opens_at: values.opensAt,
    },
    pollStateResultSchema,
    'The poll could not be scheduled. Check readiness and retry.',
  );
}

export async function withdrawPollSchedule(input: unknown, requestId: string) {
  const { context, societyId } = await getPollContext(
    'poll:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(pollReasonInputSchema, input);
  return callPollRpc(
    context,
    'poll_schedule_withdraw',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_reason: values.reason,
    },
    pollScheduleWithdrawResultSchema,
    'The scheduled poll could not be withdrawn. Refresh and retry.',
  );
}

export async function extendPollDeadline(input: unknown, requestId: string) {
  const { context, societyId } = await getPollContext(
    'poll:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(pollDeadlineExtendInputSchema, input);
  const result = await callPollRpc(
    context,
    'poll_deadline_extend',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_closes_at: values.closesAt,
      p_reason: values.reason,
    },
    pollDeadlineExtendResultSchema,
    'The poll deadline was not extended. Check the new closing time and retry.',
  );
  if (result.outcome === 'completed') {
    throw new ConflictError(
      'expired',
      'The poll has closed and was completed. The deadline was not extended; refresh to see its final status.',
    );
  }
  return result;
}

export async function completePollEarly(input: unknown, requestId: string) {
  const { context, societyId } = await getPollContext(
    'poll:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(pollReasonInputSchema, input);
  return callPollRpc(
    context,
    'poll_complete_early',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_reason: values.reason,
    },
    pollStateResultSchema,
    'The poll could not be completed. Refresh and retry.',
  );
}

export async function cancelPoll(input: unknown, requestId: string) {
  const { context, societyId } = await getPollContext(
    'poll:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(pollReasonInputSchema, input);
  return callPollRpc(
    context,
    'poll_cancel',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_reason: values.reason,
    },
    pollStateResultSchema,
    'The poll could not be cancelled. Refresh and retry.',
  );
}

export async function updatePollSettings(input: unknown, requestId: string) {
  const { context, societyId } = await getPollContext(
    'poll:manage',
    true,
    requestId,
  );
  const settings = parseModuleInput(pollSettingsInputSchema, input);
  return callPollRpc(
    context,
    'poll_settings_update',
    { p_society_id: societyId, p_settings: settings },
    pollSettingsResultSchema,
    'The voting setting was not saved. Refresh and retry.',
  );
}
