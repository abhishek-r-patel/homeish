// Validate Polls & Voting settings, database read models and operation results.
import { z } from 'zod';

export const DEFAULT_POLL_SETTINGS = {
  tenant_voting_default: false,
  official_voting_enabled: false,
  official_legal_type: null,
  dispute_window_days: 5,
  nomination_supporters_enabled: false,
  multi_post_win_rule: 'candidate_choice',
} as const;

export const pollSettingsSchema = z
  .object({
    tenant_voting_default: z.boolean().optional(),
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

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const nullableTimestamp = timestamp.nullable();
const nullableText = z.string().nullable();
const pollStatus = z.enum([
  'draft',
  'scheduled',
  'active',
  'completed',
  'cancelled',
]);
const votingType = z.enum(['public', 'private']);
const selectionMode = z.enum(['single', 'multiple']);
const version = z.number().int().min(1).max(2_147_483_647);

const pollOptionSchema = z
  .object({
    id: uuid,
    label: z.string(),
    position: z.number().int().min(0),
  })
  .strict();

const pollCandidateSchema = z
  .object({
    id: uuid,
    name: z.string(),
    position: z.number().int().min(0),
  })
  .strict();

const pollOfficeSchema = z
  .object({
    id: uuid,
    name: z.string(),
    position: z.number().int().min(0),
    candidates: z.array(pollCandidateSchema),
  })
  .strict();

const pollUnitSchema = z
  .object({
    unitId: uuid,
    unitLabel: z.string(),
    isRepresentative: z.boolean(),
    submitted: z.boolean(),
  })
  .strict();

const memberVoteSchema = z
  .object({
    id: uuid,
    title: z.string(),
    instructions: nullableText,
    votingType,
    selectionMode,
    selectionLimit: z.number().int().nullable(),
    status: pollStatus,
    opensAt: nullableTimestamp,
    closesAt: nullableTimestamp,
    completedAt: nullableTimestamp,
    cancelledAt: nullableTimestamp,
    cancellationReason: nullableText,
    completionMode: z.enum(['deadline', 'early']).nullable(),
    completionReason: nullableText,
  })
  .strict();

export const pollMemberListSchema = z
  .object({
    votes: z.array(
      z
        .object({
          id: uuid,
          title: z.string(),
          votingType,
          status: pollStatus,
          opensAt: nullableTimestamp,
          closesAt: nullableTimestamp,
          completedAt: nullableTimestamp,
          cancelledAt: nullableTimestamp,
          units: z.array(pollUnitSchema),
        })
        .strict(),
    ),
  })
  .strict();

export const pollMemberGetSchema = z
  .object({
    vote: memberVoteSchema,
    options: z.array(pollOptionSchema).nullable(),
    offices: z.array(pollOfficeSchema).nullable(),
    units: z.array(
      z
        .object({
          unitId: uuid,
          unitLabel: z.string(),
          representativeName: z.string(),
          isRepresentative: z.boolean(),
          submitted: z.boolean(),
          myOptionIds: z.array(uuid).nullable(),
        })
        .strict(),
    ),
  })
  .strict();

const readinessIssue = z.enum([
  'title_missing',
  'closes_at_missing',
  'closes_at_too_soon',
  'closes_at_too_far',
  'opens_at_invalid',
  'options_too_few',
  'option_limit_invalid',
  'offices_missing',
  'office_without_candidates',
  'instructions_missing',
  'electorate_empty',
]);

export const pollAdminListSchema = z
  .object({
    canManage: z.boolean(),
    votes: z.array(
      z
        .object({
          id: uuid,
          title: z.string(),
          votingType,
          status: pollStatus,
          opensAt: nullableTimestamp,
          closesAt: nullableTimestamp,
          completedAt: nullableTimestamp,
          cancelledAt: nullableTimestamp,
          eligible: z.number().int().min(0).nullable(),
          submitted: z.number().int().min(0).nullable(),
          updatedAt: timestamp,
        })
        .strict(),
    ),
  })
  .strict();

export const pollAdminGetSchema = z
  .object({
    canManage: z.boolean(),
    vote: memberVoteSchema
      .extend({
        revision: version,
        tenantVotingOverride: z.boolean().nullable(),
        tenantVoting: z.boolean().nullable(),
        tenantVotingEffective: z.boolean(),
        blockIds: z.array(uuid),
        createdAt: timestamp,
        scheduledAt: nullableTimestamp,
        activatedAt: nullableTimestamp,
        withdrawnAt: nullableTimestamp,
        withdrawalReason: nullableText,
      })
      .strict(),
    options: z.array(pollOptionSchema),
    offices: z.array(pollOfficeSchema),
    readiness: z
      .object({
        ready: z.boolean(),
        issues: z.array(readinessIssue),
      })
      .strict(),
    electoratePreview: z
      .object({
        eligibleUnits: z.number().int().min(0),
        unitsWithoutVoter: z.array(
          z.object({ unitId: uuid, unitLabel: z.string() }).strict(),
        ),
      })
      .strict()
      .nullable(),
    turnout: z
      .object({
        eligible: z.number().int().min(0),
        submitted: z.number().int().min(0),
      })
      .strict()
      .nullable(),
  })
  .strict();

export const pollResultsSchema = z
  .object({
    voteId: uuid,
    votingType,
    status: pollStatus,
    selectionMode,
    eligible: z.number().int().min(0),
    submitted: z.number().int().min(0),
    options: z
      .array(
        z
          .object({
            id: uuid,
            label: z.string(),
            count: z.number().int().min(0),
          })
          .strict(),
      )
      .nullable(),
    offices: z
      .array(
        z
          .object({
            id: uuid,
            name: z.string(),
            candidates: z.array(
              z
                .object({
                  id: uuid,
                  name: z.string(),
                  count: z.number().int().min(0),
                })
                .strict(),
            ),
            notaCount: z.number().int().min(0),
          })
          .strict(),
      )
      .nullable(),
    responses: z
      .array(
        z
          .object({
            unitLabel: z.string(),
            representativeName: z.string(),
            optionIds: z.array(uuid),
          })
          .strict(),
      )
      .nullable(),
    advisoryResponse: z
      .object({
        text: z.string(),
        releasedAt: timestamp,
        status: z.literal('published'),
      })
      .nullable(),
  })
  .strict();

export const pollAdvisoryResponseSchema = z
  .object({
    vote_id: uuid,
    text: z.string(),
    status: z.enum(['draft', 'published', 'withdrawn']),
    updated_at: timestamp,
    released_at: timestamp.nullable(),
  })
  .nullable();
export type PollAdvisoryResponse = z.infer<typeof pollAdvisoryResponseSchema>;

export const pollParticipationSchema = z
  .object({
    eligible: z.number().int().min(0),
    submitted: z.number().int().min(0),
    units: z
      .array(
        z
          .object({
            unitId: uuid,
            unitLabel: z.string(),
            representativeName: z.string(),
            submitted: z.boolean(),
          })
          .strict(),
      )
      .nullable(),
  })
  .strict();

export const pollExportSchema = z
  .object({
    societyName: z.string(),
    vote: memberVoteSchema
      .pick({
        id: true,
        title: true,
        votingType: true,
        selectionMode: true,
        selectionLimit: true,
        opensAt: true,
        closesAt: true,
        completedAt: true,
        completionMode: true,
      })
      .strict(),
    eligible: z.number().int().min(0),
    submitted: z.number().int().min(0),
    options: z
      .array(
        z
          .object({
            id: uuid,
            label: z.string(),
            count: z.number().int().min(0),
          })
          .strict(),
      )
      .nullable(),
    offices: z
      .array(
        z
          .object({
            id: uuid,
            name: z.string(),
            candidates: z.array(
              z
                .object({
                  id: uuid,
                  name: z.string(),
                  count: z.number().int().min(0),
                })
                .strict(),
            ),
            notaCount: z.number().int().min(0),
          })
          .strict(),
      )
      .nullable(),
    responses: z
      .array(
        z
          .object({
            unitLabel: z.string(),
            representativeName: z.string(),
            optionIds: z.array(uuid),
          })
          .strict(),
      )
      .nullable(),
    roster: z
      .array(
        z
          .object({ unitLabel: z.string(), representativeName: z.string() })
          .strict(),
      )
      .nullable(),
  })
  .strict();

export const pollRepresentativesSchema = z
  .object({
    canManageAll: z.boolean(),
    units: z.array(
      z
        .object({
          unitId: uuid,
          unitLabel: z.string(),
          blockName: nullableText,
          version: z.number().int().min(0),
          designated: z
            .object({
              membershipId: uuid,
              name: z.string(),
              relationship: z.enum(['owner', 'tenant', 'family']),
            })
            .strict()
            .nullable(),
          effective: z
            .object({
              membershipId: uuid,
              name: z.string(),
              relationship: z.enum(['owner', 'tenant', 'family']),
            })
            .strict()
            .nullable(),
          options: z.array(
            z
              .object({
                membershipId: uuid,
                name: z.string(),
                relationship: z.enum(['owner', 'tenant', 'family']),
                isPrimary: z.boolean(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
  })
  .strict();

export const pollWriteResultSchema = z
  .object({ voteId: uuid, revision: version })
  .strict();
export const pollStateResultSchema = z
  .object({ voteId: uuid, status: pollStatus })
  .strict();
export const pollScheduleWithdrawResultSchema = z
  .object({ voteId: uuid, status: pollStatus, revision: version })
  .strict();
export const pollDeadlineExtendResultSchema = z
  .object({
    voteId: uuid,
    closesAt: timestamp,
    outcome: z.enum(['extended', 'completed']),
  })
  .strict();
export const pollDraftDeleteResultSchema = z
  .object({ deleted: z.literal(true) })
  .strict();
export const pollSettingsResultSchema = z
  .object({ settings: pollSettingsSchema })
  .strict();
export const pollRepresentativeResultSchema = z
  .object({ unitId: uuid, version: z.number().int().min(0) })
  .strict();
export const pollBallotResultSchema = z
  .object({ voteId: uuid, unitId: uuid, submitted: z.literal(true) })
  .strict();

export type PollStatus = z.infer<typeof pollStatus>;
export type PollVotingType = z.infer<typeof votingType>;
export type PollMemberList = z.infer<typeof pollMemberListSchema>;
export type PollMemberVote = z.infer<typeof pollMemberGetSchema>;
export type PollAdminList = z.infer<typeof pollAdminListSchema>;
export type PollAdminVote = z.infer<typeof pollAdminGetSchema>;
export type PollResults = z.infer<typeof pollResultsSchema>;
export type PollParticipation = z.infer<typeof pollParticipationSchema>;
export type PollExport = z.infer<typeof pollExportSchema>;
export type PollRepresentatives = z.infer<typeof pollRepresentativesSchema>;
