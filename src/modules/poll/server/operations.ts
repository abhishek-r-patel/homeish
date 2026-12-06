// Create and save regular poll drafts for the admin screen and meeting module.
import 'server-only';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import {
  pollDraftCreateInputSchema,
  pollDraftSaveInputSchema,
} from '../schemas/poll-inputs';
import { pollWriteResultSchema } from '../schemas/validation';
import { callPollRpc, getPollContext } from './poll-rpc';

export async function createPollDraft(input: unknown, requestId: string) {
  const { context, societyId } = await getPollContext(
    'poll:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(pollDraftCreateInputSchema, input);
  return callPollRpc(
    context,
    'poll_draft_create',
    {
      p_society_id: societyId,
      p_client_request_id: values.clientRequestId,
      p_voting_type: values.votingType,
    },
    pollWriteResultSchema,
    'The poll was not created. Refresh and retry.',
  );
}

export async function savePollDraft(input: unknown, requestId: string) {
  const { context, societyId } = await getPollContext(
    'poll:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(pollDraftSaveInputSchema, input);
  return callPollRpc(
    context,
    'poll_draft_save',
    {
      p_society_id: societyId,
      p_vote_id: values.voteId,
      p_expected_revision: values.expectedRevision,
      p_draft: values.draft,
    },
    pollWriteResultSchema,
    'The draft was not saved. Check the poll details and retry.',
  );
}
