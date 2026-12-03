// Apply P46 dispute evidence, officer decisions and election cost links.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  FILE_CONTENT_TYPES,
  verifyFileAttachment,
} from '../../../core/files/attachments';
import {
  getElectionContext,
  getElectionOfficerContext,
} from './election-context';
import {
  pollElectionDisputeInputSchema,
  pollElectionDisputeUpdateInputSchema,
  pollElectionExpenseInputSchema,
} from './election-result-inputs';

export async function raisePollElectionDispute(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getElectionContext(
    'poll:vote',
    true,
    requestId,
  );
  const value = parseModuleInput(pollElectionDisputeInputSchema, input);
  if (value.filePath) {
    await verifyFileAttachment(context, {
      bucket: 'poll-dispute-files',
      contentTypes: FILE_CONTENT_TYPES,
      ownerPath: `${societyId}/elections/${value.electionId}/disputes/${context.userId}`,
      path: value.filePath,
      societyId,
    });
  }
  return callModuleRpc(
    context,
    'poll_election_dispute_raise',
    {
      p_society_id: societyId,
      p_election_id: value.electionId,
      p_text: value.text,
      p_file_path: value.filePath,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Could not raise the dispute. Check the window and attachment.',
  );
}

export async function updatePollElectionDispute(
  input: unknown,
  requestId: string,
  officerSocietyId?: string,
) {
  const value = parseModuleInput(pollElectionDisputeUpdateInputSchema, input);
  const standard = officerSocietyId
    ? null
    : await getElectionContext('poll:manage', true, requestId);
  const context = officerSocietyId
    ? await getElectionOfficerContext(requestId, true)
    : standard!.context;
  return callModuleRpc(
    context,
    'poll_election_dispute_update',
    {
      p_society_id: officerSocietyId ?? standard!.societyId,
      p_dispute_id: value.disputeId,
      p_status: value.status,
      p_resolution_note: value.resolutionNote.trim() || null,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Could not update the dispute.',
  );
}

export async function linkPollElectionExpense(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getElectionContext(
    'poll:manage',
    true,
    requestId,
  );
  const value = parseModuleInput(pollElectionExpenseInputSchema, input);
  return callModuleRpc(
    context,
    'poll_election_expense_link',
    {
      p_society_id: societyId,
      p_election_id: value.electionId,
      p_expense_id: value.expenseId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose a posted Accounts expense.',
  );
}
