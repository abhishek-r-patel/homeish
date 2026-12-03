// Validate election voter-roster, nomination-decision and supporter commands.
import { z } from 'zod';

const uuid = z.uuid();
const electionId = z.object({ electionId: uuid }).strict();
const reason = z.string().trim().min(1).max(500);

export const pollElectionVotersInitInputSchema = electionId;

export const pollElectionVoterSetInputSchema = z
  .object({
    electionId: uuid,
    unitId: uuid,
    membershipId: uuid,
    expectedRevision: z.number().int().positive(),
  })
  .strict();

export const pollElectionVoterRemoveInputSchema = z
  .object({ electionId: uuid, unitId: uuid, reason })
  .strict();

export const pollElectionVoterRestoreInputSchema = z
  .object({ electionId: uuid, unitId: uuid })
  .strict();

export const pollElectionNominationDecisionInputSchema = z
  .object({
    nominationId: uuid,
    accept: z.boolean(),
    reason: z.string().max(500),
  })
  .strict()
  .superRefine((value, context) => {
    if (!value.accept && !value.reason.trim()) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Give a reason for rejecting the nomination.',
      });
    }
  });

export const pollElectionSupportersInputSchema = z
  .object({
    nominationId: uuid,
    proposerUserId: uuid,
    seconderUserId: uuid,
  })
  .strict()
  .refine((value) => value.proposerUserId !== value.seconderUserId, {
    message: 'Choose two different supporters.',
  });
