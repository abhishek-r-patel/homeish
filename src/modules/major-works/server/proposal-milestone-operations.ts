// Read and save P50 milestones and archived proposals.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { contextFor } from './operation-context';
import {
  majorWorksMilestoneInputSchema,
  majorWorksMilestonesSchema,
} from '@/modules/major-works/schemas/consent-validation';
import { majorWorksProposalArchiveInputSchema } from '@/modules/major-works/schemas/summary-validation';

export async function listMajorWorksMilestones(proposalId: string) {
  const { context, societyId } = await contextFor('admin_read');
  return callModuleRpc(
    context,
    'major_works_milestones_list',
    {
      p_society_id: societyId,
      p_proposal_id: z.uuid().parse(proposalId),
    },
    majorWorksMilestonesSchema,
    'Could not load redevelopment milestones.',
  );
}

export async function saveMajorWorksMilestone(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksMilestoneInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_milestone_save',
    {
      p_society_id: societyId,
      p_milestone_id: value.milestoneId,
      p_proposal_id: value.proposalId,
      p_title: value.title,
      p_planned_on: value.plannedOn,
      p_actual_on: value.actualOn,
      p_status: value.status,
      p_note: value.note,
      p_position: value.position,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the milestone date, status and position.',
  );
}

export async function archiveMajorWorksProposal(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksProposalArchiveInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_proposal_archive',
    {
      p_society_id: societyId,
      p_proposal_id: value.proposalId,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Archive only selected, rejected or withdrawn proposals.',
  );
}
