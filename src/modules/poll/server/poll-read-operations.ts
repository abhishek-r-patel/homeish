// Read Polls & Voting workspaces, participation and completed export snapshots.
import 'server-only';
import { z } from 'zod';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import { AppError, createRequestId } from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import { pollVoteInputSchema } from '../schemas/poll-inputs';
import {
  DEFAULT_POLL_SETTINGS,
  pollAdminGetSchema,
  pollAdminListSchema,
  pollExportSchema,
  pollMemberGetSchema,
  pollMemberListSchema,
  pollParticipationSchema,
  pollRepresentativesSchema,
  pollResultsSchema,
  pollSettingsSchema,
} from '../schemas/validation';
import { callPollRpc, getPollContext, type PollPermission } from './poll-rpc';
import { getPollAdvisoryResponse } from './advisory-responses';

export async function getPollMemberList() {
  const { context, societyId } = await getPollContext('poll:vote');
  return callPollRpc(
    context,
    'poll_member_list',
    { p_society_id: societyId },
    pollMemberListSchema,
    'Could not load polls. Refresh and retry.',
  );
}

export async function getPollMemberVote(voteId: unknown) {
  const { context, societyId } = await getPollContext('poll:vote');
  const values = parseModuleInput(pollVoteInputSchema, { voteId });
  return callPollRpc(
    context,
    'poll_member_get',
    { p_society_id: societyId, p_vote_id: values.voteId },
    pollMemberGetSchema,
    'Could not load this poll. Refresh and retry.',
  );
}

export async function getPollAdminList() {
  const { context, societyId } = await getPollContext('poll:list');
  return callPollRpc(
    context,
    'poll_admin_list',
    { p_society_id: societyId },
    pollAdminListSchema,
    'Could not load polls. Refresh and retry.',
  );
}

export async function getPollSettings() {
  const { context, societyId } = await getPollContext('poll:manage');
  const { data, error } = await context.db
    .from('module_configs')
    .select('settings')
    .eq('society_id', societyId)
    .eq('module_key', 'poll')
    .maybeSingle();
  if (error) {
    throw new Error('Could not load poll settings.', { cause: error });
  }
  const settings = pollSettingsSchema.parse(data?.settings ?? {});
  return { ...DEFAULT_POLL_SETTINGS, ...settings };
}

export async function getPollBlocks() {
  const { context, societyId } = await getPollContext('poll:manage');
  const { data, error } = await context.db
    .from('blocks')
    .select('id, name')
    .eq('society_id', societyId)
    .eq('active', true)
    .order('name', { ascending: true })
    .limit(500);
  if (error) {
    throw new Error('Could not load active blocks.', { cause: error });
  }
  return z
    .array(z.object({ id: z.uuid(), name: z.string() }).strict())
    .parse(data);
}

export async function getPollAdminVote(voteId: unknown) {
  const { context, societyId } = await getPollContext('poll:list');
  const values = parseModuleInput(pollVoteInputSchema, { voteId });
  return callPollRpc(
    context,
    'poll_admin_get',
    { p_society_id: societyId, p_vote_id: values.voteId },
    pollAdminGetSchema,
    'Could not load this poll. Refresh and retry.',
  );
}

export async function getPollResults(voteId: unknown) {
  const context = await buildRequestContext(createRequestId());
  const permission: PollPermission = context.roles.some(
    (role) => role === 'admin' || role === 'committee',
  )
    ? 'poll:list'
    : 'poll:vote';
  authorizeRequest(context, { moduleKey: 'poll', permission });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  const values = parseModuleInput(pollVoteInputSchema, { voteId });
  const results = await callPollRpc(
    context,
    'poll_results_get',
    { p_society_id: context.societyId, p_vote_id: values.voteId },
    pollResultsSchema.extend({
      advisoryResponse: pollResultsSchema.shape.advisoryResponse.default(null),
    }),
    'Could not load poll results. Refresh and retry.',
  );
  const advisory = await getPollAdvisoryResponse(values.voteId);
  return {
    ...results,
    advisoryResponse:
      advisory?.status === 'published' && advisory.released_at
        ? {
            text: advisory.text,
            releasedAt: advisory.released_at,
            status: 'published' as const,
          }
        : null,
  };
}

export async function getPollParticipation(voteId: unknown) {
  const { context, societyId } = await getPollContext('poll:list');
  const values = parseModuleInput(pollVoteInputSchema, { voteId });
  return callPollRpc(
    context,
    'poll_participation_get',
    { p_society_id: societyId, p_vote_id: values.voteId },
    pollParticipationSchema,
    'Could not load the participation list. Refresh and retry.',
  );
}

export async function getPollExport(voteId: unknown) {
  const { context, societyId } = await getPollContext('poll:list');
  const values = parseModuleInput(pollVoteInputSchema, { voteId });
  return callPollRpc(
    context,
    'poll_export_get',
    { p_society_id: societyId, p_vote_id: values.voteId },
    pollExportSchema,
    'Could not prepare this poll export. Refresh and retry.',
  );
}

export async function getPollRepresentatives() {
  const context = await buildRequestContext(createRequestId());
  const isAdmin = context.roles.includes('admin');
  const permission: PollPermission = isAdmin ? 'poll:manage' : 'poll:vote';
  authorizeRequest(context, { moduleKey: 'poll', permission });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  const representatives = await callPollRpc(
    context,
    'poll_representatives_get',
    { p_society_id: context.societyId },
    pollRepresentativesSchema,
    'Could not load voting representatives. Refresh and retry.',
  );
  return {
    ...representatives,
    canSetRepresentative: isAdmin || context.roles.includes('resident'),
  };
}
