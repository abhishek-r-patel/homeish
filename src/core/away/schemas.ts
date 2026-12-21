// Validate finite Away schedules, caretakers, invitations and state changes.
import { z } from 'zod';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const version = z.number().int().nonnegative();

export const awaySettingSchema = z
  .object({ enabled: z.boolean(), version })
  .strict();

export const awaySettingInputSchema = z
  .object({ enabled: z.boolean(), expectedVersion: version })
  .strict();

export const awayPeriodSchema = z
  .object({
    id: uuid,
    startsAt: timestamp,
    endsAt: timestamp,
    status: z.enum(['scheduled', 'active', 'ended', 'cancelled']),
    version: version.refine((value) => value > 0),
  })
  .strict();

export const awayScheduleSchema = z
  .object({
    id: uuid,
    unitId: uuid,
    repeatKind: z.enum([
      'once',
      'weekly',
      'alternate_week',
      'monthly',
      'custom',
    ]),
    status: z.enum(['draft', 'scheduled', 'active', 'ended', 'cancelled']),
    version: version.refine((value) => value > 0),
    periods: z.array(awayPeriodSchema).min(1).max(400),
  })
  .strict();

export const awayPeriodInputSchema = z
  .object({
    startsAt: timestamp,
    endsAt: timestamp,
  })
  .strict()
  .refine(
    ({ startsAt, endsAt }) => Date.parse(endsAt) > Date.parse(startsAt),
    'Every Away occurrence needs a later end.',
  );

export const awayScheduleInputSchema = z
  .object({
    unitId: uuid,
    repeatKind: z.enum([
      'once',
      'weekly',
      'alternate_week',
      'monthly',
      'custom',
    ]),
    periods: z.array(awayPeriodInputSchema).min(1).max(400),
    clientRequestId: uuid,
  })
  .strict();

export const awayScheduleReviewInputSchema = z
  .object({
    unitId: uuid,
    periods: z.array(awayPeriodInputSchema).min(1).max(400),
  })
  .strict();

export const awayScheduleReviewSchema = z
  .object({
    periods: z.array(awayPeriodInputSchema).min(1).max(400),
    existingPeriods: z.array(
      z.object({
        id: uuid,
        startsAt: timestamp,
        endsAt: timestamp,
        version: version.refine((value) => value > 0),
      }),
    ),
    continuousDays: z.number().nonnegative(),
    proposedDays: z.number().nonnegative(),
    requiresExtension: z.boolean(),
    current: z.boolean(),
    nextStart: timestamp.nullable(),
    sources: z
      .object({
        visitorPasses: z.number().int().nonnegative(),
        frequentVisitors: z.number().int().nonnegative(),
        pendingDeliveries: z.number().int().nonnegative(),
      })
      .strict(),
    sourceOptions: z
      .object({
        visitorPasses: z.array(
          z.object({
            id: uuid,
            name: z.string(),
            startsAt: timestamp,
            endsAt: timestamp,
          }),
        ),
        frequentVisitors: z.array(
          z.object({
            id: uuid,
            name: z.string(),
          }),
        ),
        workerPasses: z.array(
          z.object({
            id: uuid,
            name: z.string(),
            startsAt: timestamp,
            endsAt: timestamp,
          }),
        ),
        pendingDeliveries: z.array(
          z.object({
            id: uuid,
            name: z.string(),
            deliveryType: z.string(),
            respondBy: timestamp,
          }),
        ),
      })
      .strict(),
    sourceVersions: z.record(z.string(), z.unknown()),
    fingerprint: z.string().regex(/^[0-9a-f]{32}$/),
  })
  .strict();

export const awayReviewedScheduleInputSchema = awayScheduleInputSchema
  .omit({ clientRequestId: true })
  .extend({
    reviewPurpose: z.enum(['new', 'extension', 'reconfirm', 'start_now']),
    previewFingerprint: z.string().regex(/^[0-9a-f]{32}$/),
    nobodyHomeConfirmed: z.boolean().refine((value) => value),
    clientRequestId: uuid,
    sourceDecisions: z
      .array(
        z
          .object({
            sourceKind: z.enum([
              'visitor_pass',
              'frequent_visitor',
              'worker_pass',
              'delivery',
              'module',
            ]),
            sourceId: uuid.nullable(),
            decision: z.enum([
              'keep',
              'cancel',
              'block',
              'wait',
              'return',
              'desk',
              'allowed',
            ]),
            startsAt: timestamp,
            endsAt: timestamp,
          })
          .strict(),
      )
      .max(500)
      .default([]),
  })
  .strict();

export const awayScheduleEditInputSchema = z
  .object({
    scheduleId: uuid,
    periodIds: z.array(uuid).min(1).max(400),
    periods: z.array(awayPeriodInputSchema).min(1).max(400),
    previewFingerprint: z.string().regex(/^[0-9a-f]{32}$/),
    expectedVersion: version.refine((value) => value > 0),
    clientRequestId: uuid,
  })
  .strict()
  .refine(
    ({ periodIds }) => new Set(periodIds).size === periodIds.length,
    'Choose each Away occurrence only once.',
  );

export const awayFlatReturnReviewSchema = z
  .object({
    currentPeriods: z.array(
      z.object({
        id: uuid,
        scheduleId: uuid,
        startsAt: timestamp,
        endsAt: timestamp,
        version: version.refine((value) => value > 0),
      }),
    ),
    nextStart: timestamp.nullable(),
    fingerprint: z.string().regex(/^[0-9a-f]{32}$/),
  })
  .strict();

export const awayFlatReturnInputSchema = z
  .object({
    unitId: uuid,
    skipFuture: z.boolean(),
    previewFingerprint: z.string().regex(/^[0-9a-f]{32}$/),
  })
  .strict();

export const awayCancelInputSchema = z
  .object({
    scheduleId: uuid,
    expectedVersion: version.refine((value) => value > 0),
  })
  .strict();

export const awayReturnInputSchema = z
  .object({
    scheduleId: uuid,
    endsAt: timestamp,
    expectedVersion: version.refine((value) => value > 0),
  })
  .strict();

export const awayVisitSchema = z
  .object({
    id: uuid,
    periodId: uuid,
    visitKind: z.enum(['helper', 'neighbour', 'outside']),
    targetMembershipId: uuid.nullable(),
    targetStaffId: uuid.nullable(),
    preapprovalId: uuid.nullable(),
    startsAt: timestamp,
    endsAt: timestamp,
    status: z.enum([
      'pending',
      'accepted',
      'declined',
      'consumed',
      'revoked',
      'expired',
    ]),
    privacyConfirmationRequired: z.boolean(),
    version: version.refine((value) => value > 0),
  })
  .strict();

export const awayVisitInputSchema = z
  .object({
    scheduleId: uuid,
    periodId: uuid,
    visitKind: z.enum(['helper', 'neighbour', 'outside']),
    targetMembershipId: uuid.nullable(),
    targetStaffId: uuid.nullable(),
    preapprovalId: uuid.nullable(),
    startsAt: timestamp,
    endsAt: timestamp,
    clientRequestId: uuid,
    agreementConfirmed: z.boolean().default(false),
  })
  .strict()
  .refine(({ startsAt, endsAt }) => Date.parse(endsAt) > Date.parse(startsAt))
  .superRefine((input, context) => {
    const targetCount = [
      input.targetMembershipId,
      input.targetStaffId,
      input.preapprovalId,
    ].filter(Boolean).length;
    if (
      input.visitKind === 'helper' &&
      (input.targetStaffId === null ||
        targetCount !== 1 ||
        !input.agreementConfirmed)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Choose one active helper.',
      });
    }
    if (
      input.visitKind === 'neighbour' &&
      (input.targetMembershipId === null || targetCount !== 1)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Choose one declared adult neighbour.',
      });
    }
    if (
      input.visitKind === 'outside' &&
      (input.preapprovalId === null ||
        targetCount !== 1 ||
        !input.agreementConfirmed)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Choose one current outside pass.',
      });
    }
  });

export const awayVisitBatchInputSchema = z
  .object({
    scheduleId: uuid,
    visitKind: z.enum(['helper', 'neighbour', 'outside']),
    targetMembershipId: uuid.nullable(),
    targetStaffId: uuid.nullable(),
    preapprovalId: uuid.nullable(),
    windows: z
      .array(
        z
          .object({
            periodId: uuid,
            startsAt: timestamp,
            endsAt: timestamp,
            earlyMinutes: z.union([z.literal(0), z.literal(5)]).default(0),
            agreementConfirmed: z.boolean().default(false),
          })
          .strict()
          .refine(
            ({ startsAt, endsAt }) => Date.parse(endsAt) > Date.parse(startsAt),
          ),
      )
      .min(1)
      .max(100),
    batchClientRequestId: uuid,
  })
  .strict()
  .refine(
    ({ windows }) =>
      new Set(windows.map(({ periodId }) => periodId)).size === windows.length,
    'Choose each Away date only once.',
  );

export const awayVisitRespondInputSchema = z
  .object({
    visitId: uuid,
    accept: z.boolean(),
    expectedVersion: version.refine((value) => value > 0),
  })
  .strict();

export const awayVisitPrivacyConfirmInputSchema = z
  .object({
    visitId: uuid,
    expectedVersion: version,
  })
  .strict();

export const awayVisitRevokeInputSchema = z
  .object({
    visitId: uuid,
    expectedVersion: version.refine((value) => value > 0),
  })
  .strict();

export const awayHelperRequestInputSchema = z
  .object({ visitId: uuid, guardId: uuid })
  .strict();

export const awayHelperResponseInputSchema = z
  .object({
    requestId: uuid,
    decision: z.enum(['allow_once', 'wait', 'cancelled']),
  })
  .strict();

export const awayInvitationInputSchema = z
  .object({ visitId: uuid, tokenHash: z.string().regex(/^[0-9a-f]{64}$/) })
  .strict();

export const awayNeighbourInvitationInputSchema = z
  .object({
    scheduleId: uuid,
    periodId: uuid,
    startsAt: timestamp,
    endsAt: timestamp,
    tokenHash: z.string().regex(/^[0-9a-f]{64}$/),
    clientRequestId: uuid,
  })
  .strict()
  .refine(({ startsAt, endsAt }) => Date.parse(endsAt) > Date.parse(startsAt));

export const awayNeighbourClaimInputSchema = z
  .object({ tokenHash: z.string().regex(/^[0-9a-f]{64}$/) })
  .strict();

export const awayNeighbourInvitationConfirmInputSchema = z
  .object({
    invitationId: uuid,
    expectedVersion: version.refine((value) => value > 0),
  })
  .strict();

export const awayNeighbourInvitationSchema = z
  .object({
    id: uuid,
    recipientName: z.string().nullable(),
    recipientUnit: z.string().nullable(),
    startsAt: timestamp,
    endsAt: timestamp,
    expiresAt: timestamp,
    status: z.enum(['invited', 'claimed', 'confirmed']),
    version: version.refine((value) => value > 0),
  })
  .strict();

export type AwaySchedule = z.infer<typeof awayScheduleSchema>;
export type AwayScheduleReview = z.infer<typeof awayScheduleReviewSchema>;
export type AwayVisit = z.infer<typeof awayVisitSchema>;
export const awayVisitCandidatesSchema = z
  .object({
    neighbours: z.array(
      z.object({
        membershipId: uuid,
        name: z.string().nullable(),
        unitId: uuid,
        unitNumber: z.string(),
      }),
    ),
    helpers: z.array(
      z.object({
        staffId: uuid,
        name: z.string(),
        staffCode: z.string(),
      }),
    ),
    passes: z.array(
      z.object({
        id: uuid,
        visitorName: z.string(),
        validFrom: timestamp,
        validTo: timestamp,
      }),
    ),
  })
  .strict();

export const awayPendingRequestSchema = z
  .object({
    requestType: z.enum(['visit', 'helper']),
    id: uuid,
    unitNumber: z.string(),
    startsAt: timestamp,
    endsAt: timestamp,
    expiresAt: timestamp,
    version: version.refine((value) => value > 0),
  })
  .strict();
