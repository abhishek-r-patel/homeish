// Read and save P50 quotes, criteria and scoring choices.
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
  majorWorksChosenQuoteInputSchema,
  majorWorksCriteriaInputSchema,
  majorWorksQuoteInputSchema,
  majorWorksQuoteRemoveInputSchema,
  majorWorksScoresInputSchema,
  majorWorksScoringSchema,
  majorWorksScoringTransitionInputSchema,
} from '@/modules/major-works/schemas/scoring-validation';

export async function getMajorWorksScoring(projectId: string) {
  const { context, societyId } = await contextFor('admin_read');
  const validProjectId = z.uuid().parse(projectId);
  const result = await callModuleRpc(
    context,
    'major_works_scoring_get',
    { p_society_id: societyId, p_project_id: validProjectId },
    majorWorksScoringSchema,
    'Could not load quote scoring.',
  );
  return {
    ...result,
    quotes: await Promise.all(
      result.quotes.map(async (quote) => {
        if (!quote.file_path) return { ...quote, file_url: null };
        const { data, error } = await context.db.storage
          .from('major-works-files')
          .createSignedUrl(quote.file_path, 300);
        if (error || !data) {
          throw new Error('Could not open the private quote file.', {
            cause: error,
          });
        }
        return { ...quote, file_url: data.signedUrl };
      }),
    ),
  };
}

export async function addMajorWorksQuote(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksQuoteInputSchema, input);
  if (value.filePath) {
    if (!context.userId) throw new AppError('FORBIDDEN');
    await verifyFileAttachment(context, {
      bucket: 'major-works-files',
      contentTypes: FILE_CONTENT_TYPES,
      maxBytes: 10 * 1024 * 1024,
      ownerPath: `${societyId}/${context.userId}/quotes`,
      path: value.filePath,
      societyId,
    });
  }
  return callModuleRpc(
    context,
    'major_works_quote_add',
    {
      p_society_id: societyId,
      p_project_id: value.projectId,
      p_vendor_quote_id: value.vendorQuoteId,
      p_vendor_name: value.vendorName,
      p_amount_paise: value.amountRupees,
      p_scope_note: value.scopeNote,
      p_file_path: value.filePath,
      p_like_for_like: value.likeForLike,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the quote, scope, amount and file.',
  );
}

export async function removeMajorWorksQuote(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksQuoteRemoveInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_quote_remove',
    {
      p_society_id: societyId,
      p_quote_id: value.quoteId,
      p_reason: value.reason,
      p_exclude: value.exclude,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Give a reason for excluding or removing the quote.',
  );
}

export async function saveMajorWorksCriteria(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksCriteriaInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_criteria_set',
    {
      p_society_id: societyId,
      p_project_id: value.projectId,
      p_items: value.criteria,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Use 2 to 8 criteria with weights totalling 100.',
  );
}

export async function transitionMajorWorksScoring(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksScoringTransitionInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_scoring_transition',
    {
      p_society_id: societyId,
      p_project_id: value.projectId,
      p_action: value.action,
      p_reason: value.reason,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the scoring state, criteria, quotes and reason.',
  );
}

export async function saveMajorWorksScores(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor('admin_read', requestId);
  const value = parseModuleInput(majorWorksScoresInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_scores_save',
    {
      p_society_id: societyId,
      p_project_id: value.projectId,
      p_items: value.items.map((item) => ({
        quote_id: item.quoteId,
        criterion_id: item.criterionId,
        score: item.score,
      })),
      p_request_trace: requestId,
    },
    z.number().int().nonnegative(),
    'Score every supplied quote and criterion from 0 to 10.',
  );
}

export async function chooseMajorWorksQuote(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksChosenQuoteInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_chosen_quote_set',
    {
      p_society_id: societyId,
      p_project_id: value.projectId,
      p_quote_id: value.quoteId,
      p_reason: value.reason,
      p_resolution_id: value.resolutionId,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose a live quote and record the society decision reason.',
  );
}
