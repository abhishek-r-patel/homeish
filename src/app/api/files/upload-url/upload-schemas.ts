// Validate every private-file upload and cleanup request before dispatch.
// Issue owner-scoped upload tokens after verifying module, society and file limits.
import { tenancyProofKindSchema } from '@/modules/tenancy/schemas/moves/validation';
import { z } from 'zod';
import {
  FILE_CONTENT_TYPES,
  MAX_FILE_BYTES,
  SOCIETY_LOGO_CONTENT_TYPES,
} from '../../../../core/files/attachments';

export const issueSchema = z.discriminatedUnion('bucket', [
  z
    .object({
      bucket: z.literal('support-files'),
      contentType: z.enum(['image/jpeg', 'image/png']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('metering-photos'),
      contentType: z.enum(['image/jpeg', 'image/png']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('handover-photos'),
      handoverId: z.uuid(),
      contentType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('amenity-deposit-evidence'),
      bookingId: z.uuid(),
      contentType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('parking-photos'),
      contentType: z.enum(['image/jpeg', 'image/png']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('patrol-photos'),
      contentType: z.enum(['image/jpeg', 'image/png']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('tenancy-files'),
      moveId: z.uuid().optional(),
      kind: tenancyProofKindSchema.optional(),
      handoverId: z.uuid().optional(),
      coveredTransferPartyId: z.uuid().nullable().optional(),
      coveredMembershipId: z.uuid().nullable().optional(),
      occupancyId: z.uuid().optional(),
      applicationOccupancyId: z.uuid().optional(),
      permitId: z.uuid().optional(),
      contentType: z.enum(FILE_CONTENT_TYPES),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
    })
    .strict()
    .superRefine((value, context) => {
      const proof = value.moveId !== undefined || value.kind !== undefined;
      const clearance =
        value.handoverId !== undefined ||
        value.coveredTransferPartyId !== undefined ||
        value.coveredMembershipId !== undefined;
      const renewal = value.occupancyId !== undefined;
      const application = value.applicationOccupancyId !== undefined;
      const permit = value.permitId !== undefined;
      if (
        (proof && (value.moveId === undefined || value.kind === undefined)) ||
        (!proof && !clearance && !renewal && !application && !permit) ||
        [proof, clearance, renewal, application, permit].filter(Boolean)
          .length !== 1
      ) {
        context.addIssue({
          code: 'custom',
          message:
            'Choose one tenancy proof, clearance agreement, application, permit or renewal upload.',
        });
      }
    }),
  z
    .object({
      bucket: z.literal('society-assets'),
      contentType: z.enum(SOCIETY_LOGO_CONTENT_TYPES),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
      societyId: z.uuid(),
      purpose: z.enum(['logo', 'billing-qr']).default('logo'),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('visitor-photos'),
      contentType: z.enum(['image/jpeg', 'image/png']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
      unitId: z.uuid(),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('delivery-photos'),
      contentType: z.enum(['image/jpeg', 'image/png']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
      unitId: z.uuid(),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('payment-proofs'),
      contentType: z.enum(['image/jpeg', 'image/png']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
      unitId: z.uuid(),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('request-files'),
      contentType: z.enum(['image/jpeg', 'image/png']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
      requestId: z.uuid(),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('notice-files'),
      contentType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
      requestId: z.uuid(),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('amc-files'),
      contentType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
      requestId: z.uuid(),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('expense-files'),
      contentType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
      requestId: z.uuid(),
      savingsInitiativeId: z.uuid().optional(),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('poll-dispute-files'),
      contentType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
      electionId: z.uuid(),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('major-works-files'),
      kind: z.enum(['audit_report', 'quote', 'proposal', 'consent_form']),
      contentType: z.enum(FILE_CONTENT_TYPES),
      sizeBytes: z
        .number()
        .int()
        .positive()
        .max(10 * 1024 * 1024),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('staff-photos'),
      contentType: z.enum(['image/jpeg', 'image/png']),
      sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
    })
    .strict(),
]);

export const pathSchema = z.discriminatedUnion('bucket', [
  z
    .object({
      bucket: z.literal('support-files'),
      path: z.string().max(500),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('society-assets'),
      path: z.string().max(500),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('staff-photos'),
      path: z.string().max(500),
    })
    .strict(),
]);

export type FileIssueInput = z.infer<typeof issueSchema>;
export type FileDeleteInput = z.infer<typeof pathSchema>;
