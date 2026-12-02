// Validate election result, dispute, outside-election and cost commands.
import { z } from 'zod';

const uuid = z.uuid();

export const pollElectionTieInputSchema = z
  .object({
    electionId: uuid,
    postId: uuid,
    candidateUserId: uuid,
    method: z.string().trim().min(1).max(200),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();

export const pollElectionPostChoiceInputSchema = z
  .object({
    electionId: uuid,
    candidateUserId: uuid,
    chosenPostId: uuid,
  })
  .strict();

export const pollElectionPostDecisionInputSchema =
  pollElectionPostChoiceInputSchema.extend({
    reason: z.string().trim().min(1).max(1000),
  });

export const pollElectionDisputeInputSchema = z
  .object({
    electionId: uuid,
    text: z.string().trim().min(1).max(2000),
    filePath: z.string().trim().max(500).nullable(),
    clientRequestId: uuid,
  })
  .strict();

export const pollElectionDisputeUpdateInputSchema = z
  .object({
    disputeId: uuid,
    status: z.enum(['under_review', 'resolved', 'rejected']),
    resolutionNote: z.string().trim().max(1000),
  })
  .strict();

export const pollElectionExternalResultInputSchema = z
  .object({
    electionId: uuid,
    postId: uuid,
    winnerName: z.string().trim().min(1).max(120),
    votesCount: z.number().int().nonnegative().nullable(),
    documentId: uuid,
    clientRequestId: uuid,
  })
  .strict();

export const pollElectionOutsideInputSchema = z
  .object({
    title: z.string().trim().min(1).max(150),
    heldOn: z.iso.date(),
    posts: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(120),
          seats: z.number().int().min(1).max(50).default(1),
          winnerName: z.string().trim().min(1).max(120),
          votesCount: z.number().int().nonnegative().nullable(),
          documentId: uuid,
        }),
      )
      .min(1)
      .max(50),
    clientRequestId: uuid,
  })
  .strict();

export const pollElectionExpenseInputSchema = z
  .object({ electionId: uuid, expenseId: uuid })
  .strict();
