// Validate election lifecycle, officer and advisory-source commands.
import { z } from 'zod';

const uuid = z.uuid();
const reason = z.string().trim().min(1).max(500);

export const pollElectionStageInputSchema = z
  .object({
    electionId: uuid,
    expectedRevision: z.number().int().positive(),
  })
  .strict();

export const pollElectionCancelInputSchema =
  pollElectionStageInputSchema.extend({ reason });

export const pollElectionOfficerAssignInputSchema = z
  .object({
    electionId: uuid,
    profileId: uuid.nullable(),
    invitedEmail: z.email().max(254).nullable(),
    clientRequestId: uuid,
  })
  .strict()
  .refine(
    (value) => (value.profileId === null) !== (value.invitedEmail === null),
    { message: 'Choose either a society member or an outside email.' },
  );

export const pollElectionOfficerConfirmInputSchema = z
  .object({
    societyId: uuid,
    electionId: uuid,
    confirmation: z.literal(
      'I am not a candidate and have no conflict of interest',
    ),
  })
  .strict();

export const pollElectionOfficerRevokeInputSchema = z
  .object({ officerId: uuid, reason })
  .strict();

export const pollElectionActivityInputSchema = z
  .object({
    electionId: uuid,
    activities: z.array(z.record(z.string(), z.unknown())).max(200),
  })
  .strict();

export const pollElectionSourceInputSchema = z
  .object({
    electionId: uuid,
    sourceType: z.enum(['notice', 'meeting', 'document']),
    sourceId: uuid,
    clientRequestId: uuid,
  })
  .strict();

export const pollElectionSourceRemoveInputSchema = z
  .object({ linkId: uuid })
  .strict();

export const pollElectionHelpersInputSchema = z
  .object({
    electionId: uuid,
    helpers: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(120),
          role: z.string().trim().min(1).max(80),
        }),
      )
      .max(50),
  })
  .strict();
