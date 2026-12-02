// Validate P46 official-election settings, forms and mutation payloads.
import { z } from 'zod';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const confirmation =
  'Our registered rules allow online voting for committee elections and I am authorised to switch this on.';

export const DEFAULT_ELECTION_SETTINGS = {
  official_voting_enabled: false,
  official_legal_type: null,
  dispute_window_days: 5,
  nomination_supporters_enabled: false,
  multi_post_win_rule: 'candidate_choice',
} as const;

export const pollElectionSettingsSchema = z
  .object({
    official_voting_enabled: z.boolean().optional(),
    official_legal_type: z
      .enum(['apartment_association', 'cooperative'])
      .nullable()
      .optional(),
    dispute_window_days: z.number().int().min(1).max(30).optional(),
    nomination_supporters_enabled: z.boolean().optional(),
    multi_post_win_rule: z
      .enum(['candidate_choice', 'returning_officer'])
      .optional(),
  })
  .strict();

export const pollOfficialVotingInputSchema = z
  .object({
    enabled: z.boolean(),
    legalType: z.enum(['apartment_association', 'cooperative']).nullable(),
    confirmation: z.string().trim().nullable(),
    clientRequestId: uuid,
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.enabled &&
      (value.legalType === null || value.confirmation !== confirmation)
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'Choose a legal type and confirm that the society allows online voting.',
      });
    }
  });

export const pollElectionSettingsInputSchema = z
  .object({
    disputeWindowDays: z.number().int().min(1).max(30),
    nominationSupportersEnabled: z.boolean(),
    multiPostWinRule: z.enum(['candidate_choice', 'returning_officer']),
    expectedUpdatedAt: timestamp,
  })
  .strict();

export const pollElectionIdSchema = z.object({ electionId: uuid }).strict();
export const pollElectionOfficerLookupSchema = z
  .object({ societyId: uuid, electionId: uuid })
  .strict();

export const pollElectionSaveInputSchema = z
  .object({
    electionId: uuid.nullable(),
    title: z.string().trim().min(1).max(150),
    nominationsOpenAt: timestamp.nullable(),
    nominationsCloseAt: timestamp.nullable(),
    votingOpensAt: timestamp.nullable(),
    votingClosesAt: timestamp.nullable(),
    posts: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(120),
          seats: z.number().int().min(1).max(50),
        }),
      )
      .min(1)
      .max(50),
    expectedRevision: z.number().int().positive().nullable(),
    clientRequestId: uuid,
  })
  .strict()
  .refine(
    (value) =>
      (value.electionId === null) === (value.expectedRevision === null),
    { message: 'Refresh the election before editing.' },
  )
  .refine(
    (value) =>
      (value.nominationsOpenAt === null) ===
        (value.nominationsCloseAt === null) &&
      (value.nominationsOpenAt === null ||
        value.nominationsCloseAt! > value.nominationsOpenAt),
    { message: 'Choose a valid nomination window.' },
  )
  .refine(
    (value) =>
      (value.votingOpensAt === null) === (value.votingClosesAt === null) &&
      (value.votingOpensAt === null ||
        value.votingClosesAt! > value.votingOpensAt),
    { message: 'Choose a valid voting window.' },
  );

export const pollElectionNominationInputSchema = z
  .object({
    electionId: uuid,
    postIds: z.array(uuid).min(1).max(50),
    clientRequestId: uuid,
  })
  .strict()
  .refine((value) => new Set(value.postIds).size === value.postIds.length);
export const pollElectionBallotInputSchema = z
  .object({
    electionId: uuid,
    unitId: uuid,
    choices: z.array(
      z.object({ postId: uuid, candidateId: uuid.nullable() }).strict(),
    ),
  })
  .strict();

export const POLL_OFFICIAL_CONFIRMATION = confirmation;
