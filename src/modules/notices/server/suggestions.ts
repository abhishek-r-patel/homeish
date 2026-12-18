// Read and create private resident notice suggestions.
import 'server-only';
import { z } from 'zod';
import { noticeRpc } from './queries';
import { getContext, parseInput } from './operation-context';
import {
  noticeSuggestionSchema,
  noticeSuggestionSubmitSchema,
  noticeSuggestionsSchema,
  noticeManagerSuggestionsSchema,
  noticeSuggestionAnswerSaveSchema,
  noticeSuggestionCloseSchema,
  noticeSuggestionIdSchema,
  noticeSuggestionOutcomeSchema,
  noticeSuggestionReleaseSchema,
} from '../schemas/followup';
import { noticeSchema } from '../schemas/validation';

const answerSaveResultSchema = z.object({
  id: z.uuid(),
  text: z.string(),
  status: z.enum(['draft', 'released']),
  updated_at: z.iso.datetime({ offset: true }),
  suggestion_id: z.uuid(),
});

export async function getMyNoticeSuggestions() {
  const { context, societyId } = await getContext('notice:suggest');
  return noticeRpc(
    context,
    'notice_suggestions_own',
    { p_society_id: societyId, p_limit: 50 },
    noticeSuggestionsSchema,
  );
}

export async function submitNoticeSuggestion(
  input: unknown,
  requestId: string,
) {
  const values = parseInput(noticeSuggestionSubmitSchema, input);
  const { context, societyId } = await getContext(
    'notice:suggest',
    true,
    requestId,
  );
  return noticeRpc(
    context,
    'notice_suggestion_submit',
    {
      p_society_id: societyId,
      p_text: values.text,
      p_client_request_id: values.clientRequestId,
      p_request_trace: context.requestId,
    },
    z.intersection(
      noticeSuggestionSchema,
      z.object({ closure_reason: z.null() }),
    ),
    { retryOnDuplicate: true },
  );
}

export async function getNoticeSuggestionQueue() {
  const { context, societyId } = await getContext('notice:suggestion:review');
  return noticeRpc(
    context,
    'notice_suggestions_queue',
    { p_society_id: societyId, p_limit: 100 },
    noticeManagerSuggestionsSchema,
  );
}

export async function reviewNoticeSuggestion(
  input: unknown,
  requestId: string,
) {
  const values = parseInput(noticeSuggestionIdSchema, input);
  const { context, societyId } = await getContext(
    'notice:suggestion:review',
    true,
    requestId,
  );
  return noticeRpc(
    context,
    'notice_suggestion_review',
    {
      p_society_id: societyId,
      p_suggestion_id: values.suggestionId,
      p_request_trace: context.requestId,
    },
    noticeSuggestionSchema,
  );
}

export async function saveNoticeSuggestionAnswer(
  input: unknown,
  requestId: string,
) {
  const values = parseInput(noticeSuggestionAnswerSaveSchema, input);
  const { context, societyId } = await getContext(
    'notice:suggestion:review',
    true,
    requestId,
  );
  return noticeRpc(
    context,
    'notice_suggestion_answer_save',
    {
      p_society_id: societyId,
      p_suggestion_id: values.suggestionId,
      p_text: values.text,
      p_expected_updated_at: values.expectedUpdatedAt,
      p_request_trace: context.requestId,
    },
    answerSaveResultSchema,
  );
}

export async function releaseNoticeSuggestionAnswer(
  input: unknown,
  requestId: string,
) {
  const values = parseInput(noticeSuggestionReleaseSchema, input);
  const { context, societyId } = await getContext(
    'notice:suggestion:release',
    true,
    requestId,
  );
  return noticeRpc(
    context,
    'notice_suggestion_release',
    {
      p_society_id: societyId,
      p_suggestion_id: values.suggestionId,
      p_expected_updated_at: values.expectedUpdatedAt,
      p_request_trace: context.requestId,
    },
    noticeSuggestionSchema,
  );
}

export async function closeNoticeSuggestion(input: unknown, requestId: string) {
  const values = parseInput(noticeSuggestionCloseSchema, input);
  const { context, societyId } = await getContext(
    'notice:suggestion:release',
    true,
    requestId,
  );
  return noticeRpc(
    context,
    'notice_suggestion_close',
    {
      p_society_id: societyId,
      p_suggestion_id: values.suggestionId,
      p_reason: values.reason,
      p_request_trace: context.requestId,
    },
    noticeSuggestionSchema,
  );
}

export async function publishNoticeSuggestionOutcome(
  input: unknown,
  requestId: string,
) {
  const values = parseInput(noticeSuggestionOutcomeSchema, input);
  const { context, societyId } = await getContext(
    'notice:suggestion:release',
    true,
    requestId,
  );
  const notice = await noticeRpc(
    context,
    'notice_suggestion_publish_outcome',
    {
      p_society_id: societyId,
      p_suggestion_id: values.suggestionId,
      p_title: values.title,
      p_body: values.body,
      p_audience: 'all',
      p_block_ids: [],
      p_explicit_privacy_confirmation: values.explicitPrivacyConfirmation,
      p_client_request_id: values.clientRequestId,
      p_request_trace: context.requestId,
    },
    noticeSchema,
    { retryOnDuplicate: true },
  );
  return notice;
}
