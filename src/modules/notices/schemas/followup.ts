// Validate private notice suggestions and their status history.
import { z } from 'zod';

const timestamp = z.iso.datetime({ offset: true });

export const NOTICE_SUGGESTION_MAX = 1000;

export const noticeSuggestionSubmitSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'Enter a private suggestion.')
      .max(
        NOTICE_SUGGESTION_MAX,
        `Use at most ${NOTICE_SUGGESTION_MAX} characters.`,
      ),
    clientRequestId: z.uuid(),
  })
  .strict();

export const noticeSuggestionSchema = z.object({
  id: z.uuid(),
  text: z.string(),
  status: z.enum(['new', 'under_review', 'answered', 'closed']),
  closure_reason: z.string().nullable(),
  answer: z
    .object({
      id: z.uuid(),
      text: z.string(),
      released_at: timestamp,
    })
    .nullable(),
  draft_answer: z
    .object({
      id: z.uuid(),
      text: z.string(),
      status: z.enum(['draft', 'released']),
      updated_at: timestamp,
      drafted_by: z.uuid(),
    })
    .nullable(),
  public_outcome_notice_id: z.uuid().nullable(),
  created_at: timestamp,
  updated_at: timestamp,
  closed_at: timestamp.nullable(),
});
export type NoticeSuggestion = z.infer<typeof noticeSuggestionSchema>;
export const noticeSuggestionsSchema = z.array(noticeSuggestionSchema);

export const noticeManagerSuggestionSchema = noticeSuggestionSchema.extend({
  author_id: z.uuid(),
  author_name: z.string().nullable(),
});
export type NoticeManagerSuggestion = z.infer<
  typeof noticeManagerSuggestionSchema
>;
export const noticeManagerSuggestionsSchema = z.array(
  noticeManagerSuggestionSchema,
);

export const noticeSuggestionIdSchema = z
  .object({ suggestionId: z.uuid() })
  .strict();

export const noticeSuggestionAnswerSaveSchema = z
  .object({
    suggestionId: z.uuid(),
    text: z.string().trim().min(1).max(NOTICE_SUGGESTION_MAX),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict();

export const noticeSuggestionReleaseSchema =
  noticeSuggestionIdSchema.safeExtend({ expectedUpdatedAt: timestamp });
export const noticeSuggestionCloseSchema = z
  .object({
    suggestionId: z.uuid(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export const noticeSuggestionOutcomeSchema = z
  .object({
    suggestionId: z.uuid(),
    title: z.string().trim().min(1).max(120),
    body: z.string().trim().min(1).max(5000),
    explicitPrivacyConfirmation: z.literal(true),
    clientRequestId: z.uuid(),
  })
  .strict();
