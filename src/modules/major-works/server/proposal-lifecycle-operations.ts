// Read and save P50 proposals, stages and private files.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { AppError } from '../../../core/errors';
import {
  FILE_CONTENT_TYPES,
  verifyFileAttachment,
} from '../../../core/files/attachments';
import { contextFor } from './operation-context';
import {
  majorWorksProposalFileInputSchema,
  majorWorksProposalInputSchema,
  majorWorksProposalsSchema,
  majorWorksProposalStageInputSchema,
} from '@/modules/major-works/schemas/proposal-validation';

export async function listMajorWorksProposals() {
  const { context, societyId } = await contextFor('admin_read');
  const result = await callModuleRpc(
    context,
    'major_works_proposals_list',
    { p_society_id: societyId },
    majorWorksProposalsSchema,
    'Could not load redevelopment proposals.',
  );
  return {
    ...result,
    proposals: await Promise.all(
      result.proposals.map(async (proposal) => ({
        ...proposal,
        files: await Promise.all(
          proposal.files.map(async (file) => {
            const { data, error } = await context.db.storage
              .from('major-works-files')
              .createSignedUrl(file.path, 300);
            if (error || !data) {
              throw new Error('Could not open the private proposal file.', {
                cause: error,
              });
            }
            return { ...file, url: data.signedUrl };
          }),
        ),
      })),
    ),
  };
}

export async function saveMajorWorksProposal(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksProposalInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_proposal_save',
    {
      p_society_id: societyId,
      p_proposal_id: value.proposalId,
      p_developer_name: value.developerName,
      p_received_on: value.receivedOn,
      p_decision_due_on: value.decisionDueOn,
      p_extra_area_bp: value.extraAreaBp,
      p_monthly_rent_paise: value.monthlyRentPaise,
      p_corpus_paise: value.corpusPaise,
      p_timeline_months: value.timelineMonths,
      p_bank_guarantee_paise: value.bankGuaranteePaise,
      p_other_terms: value.otherTerms,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the developer, dates and offer terms.',
  );
}

export async function setMajorWorksProposalStage(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksProposalStageInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_proposal_stage_set',
    {
      p_society_id: societyId,
      p_proposal_id: value.proposalId,
      p_stage: value.stage,
      p_reason: value.reason,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose an allowed stage and give a reason for rejected or withdrawn.',
  );
}

export async function addMajorWorksProposalFile(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksProposalFileInputSchema, input);
  if (!context.userId) throw new AppError('FORBIDDEN');
  const details = await verifyFileAttachment(context, {
    bucket: 'major-works-files',
    contentTypes: FILE_CONTENT_TYPES,
    maxBytes: 10 * 1024 * 1024,
    ownerPath: `${societyId}/${context.userId}/proposals`,
    path: value.path,
    societyId,
  });
  return callModuleRpc(
    context,
    'major_works_proposal_file_add',
    {
      p_society_id: societyId,
      p_proposal_id: value.proposalId,
      p_path: value.path,
      p_content_type: details.contentType,
      p_size_bytes: details.sizeBytes,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the proposal evidence file and proposal.',
  );
}
