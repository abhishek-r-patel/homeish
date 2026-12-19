// Validate regular poll form payloads and lifecycle commands at their boundaries.
import { z } from 'zod';

export const POLL_TITLE_MAX = 150;
export const POLL_INSTRUCTIONS_MAX = 2000;
export const POLL_OPTION_LABEL_MAX = 200;
export const POLL_CANDIDATE_NAME_MAX = 120;
export const POLL_REASON_MAX = 500;
export const POLL_BLOCK_LIMIT = 500;
export const POLL_OPTION_LIMIT = 100;
export const POLL_OFFICE_LIMIT = 20;
export const POLL_CANDIDATE_LIMIT = 50;

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const nullableTimestamp = timestamp.nullable();
const votingType = z.enum(['public', 'private']);
const selectionMode = z.enum(['single', 'multiple']);
const version = z.number().int().min(1).max(2_147_483_647);

const candidateInputSchema = z
  .object({
    name: z.string().trim().min(1).max(POLL_CANDIDATE_NAME_MAX),
  })
  .strict();

const officeInputSchema = z
  .object({
    name: z.string().trim().min(1).max(POLL_CANDIDATE_NAME_MAX),
    candidates: z.array(candidateInputSchema).max(POLL_CANDIDATE_LIMIT),
  })
  .strict();

const optionInputSchema = z
  .object({
    label: z.string().trim().min(1).max(POLL_OPTION_LABEL_MAX),
  })
  .strict();

export const pollDraftInputSchema = z
  .object({
    title: z.string().trim().max(POLL_TITLE_MAX),
    instructions: z.string().trim().max(POLL_INSTRUCTIONS_MAX).nullable(),
    opensAt: nullableTimestamp,
    closesAt: nullableTimestamp,
    selectionMode,
    selectionLimit: z.number().int().min(1).max(100).nullable(),
    tenantVotingOverride: z.boolean().nullable(),
    blockIds: z.array(uuid).max(POLL_BLOCK_LIMIT),
    options: z.array(optionInputSchema).max(POLL_OPTION_LIMIT),
    offices: z.array(officeInputSchema).max(POLL_OFFICE_LIMIT),
  })
  .strict()
  .superRefine((draft, context) => {
    if (draft.selectionMode === 'single' && draft.selectionLimit !== 1) {
      context.addIssue({
        code: 'custom',
        path: ['selectionLimit'],
        message: 'Single-select polls allow exactly one selection.',
      });
    }
    if (draft.selectionMode === 'multiple' && draft.selectionLimit === 1) {
      context.addIssue({
        code: 'custom',
        path: ['selectionLimit'],
        message: 'Choose a limit of 2 or more, or leave it uncapped.',
      });
    }
    if (new Set(draft.blockIds).size !== draft.blockIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['blockIds'],
        message: 'Choose each block only once.',
      });
    }
  });

export const pollDraftCreateInputSchema = z
  .object({
    votingType,
    clientRequestId: uuid,
  })
  .strict();

export const pollDraftSaveInputSchema = z
  .object({
    voteId: uuid,
    expectedRevision: version,
    draft: pollDraftInputSchema,
  })
  .strict();

export const pollDraftDeleteInputSchema = z
  .object({ voteId: uuid, expectedRevision: version })
  .strict();

export const pollScheduleInputSchema = z
  .object({
    voteId: uuid,
    expectedRevision: version,
    opensAt: timestamp,
  })
  .strict();

export const pollVoteInputSchema = z.object({ voteId: uuid }).strict();

export const pollAdvisorySaveInputSchema = z
  .object({
    voteId: uuid,
    text: z.string().trim().min(1).max(1000),
    expectedUpdatedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .strict();

export const pollAdvisoryPublishInputSchema = z
  .object({
    voteId: uuid,
    expectedUpdatedAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export const pollReasonInputSchema = z
  .object({
    voteId: uuid,
    reason: z.string().trim().min(1).max(POLL_REASON_MAX),
  })
  .strict();

export const pollDeadlineExtendInputSchema = pollReasonInputSchema.extend({
  closesAt: timestamp,
});

export const pollSettingsInputSchema = z
  .object({
    tenant_voting_default: z.boolean(),
  })
  .strict();

export const pollRepresentativeSetInputSchema = z
  .object({
    unitId: uuid,
    membershipId: uuid.nullable(),
    expectedVersion: z.number().int().min(0).max(2_147_483_647),
  })
  .strict();

export const pollPublicBallotInputSchema = z
  .object({
    voteId: uuid,
    unitId: uuid,
    optionIds: z.array(uuid).min(1).max(POLL_OPTION_LIMIT),
  })
  .strict()
  .refine(({ optionIds }) => new Set(optionIds).size === optionIds.length, {
    path: ['optionIds'],
    message: 'Choose each option only once.',
  });

export const pollPrivateBallotInputSchema = z
  .object({
    voteId: uuid,
    unitId: uuid,
    choices: z
      .array(
        z.object({ officeId: uuid, candidateId: uuid.nullable() }).strict(),
      )
      .max(POLL_OFFICE_LIMIT),
  })
  .strict()
  .refine(
    ({ choices }) =>
      new Set(choices.map(({ officeId }) => officeId)).size === choices.length,
    { path: ['choices'], message: 'Choose once for each office.' },
  );

export type PollDraft = z.infer<typeof pollDraftInputSchema>;
