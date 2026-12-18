// Validate independent service milestone submission and review.
import { z } from 'zod';

export const vendorServiceReceiptSubmitInputSchema = z
  .object({
    lineId: z.uuid(),
    submittedThousandths: z.number().int().positive(),
    evidenceReference: z.string().trim().min(1).max(200),
    summary: z.string().trim().min(1).max(1000),
    clientRequestId: z.uuid(),
  })
  .strict();

export const vendorServiceReceiptReviewInputSchema = z
  .object({
    eventId: z.uuid(),
    decision: z.enum(['accepted', 'rejected']),
    reason: z.string().trim().max(500).nullable().default(null),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.decision === 'rejected' &&
      (value.reason === null || value.reason.length < 5)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Give a reason for rejecting service evidence.',
      });
    }
  });

export const vendorServiceReceiptSchema = z.object({
  id: z.uuid(),
  society_id: z.uuid(),
  line_id: z.uuid(),
  submitted_thousandths: z.number().int().positive(),
  evidence_reference: z.string(),
  summary: z.string(),
  status: z.enum(['pending', 'accepted', 'rejected']),
  submitted_at: z.iso.datetime({ offset: true }),
  submitted_by: z.uuid(),
  reviewed_at: z.iso.datetime({ offset: true }).nullable(),
  reviewed_by: z.uuid().nullable(),
  review_reason: z.string().nullable(),
});
