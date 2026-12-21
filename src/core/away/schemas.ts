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
      (input.targetStaffId === null || targetCount !== 1)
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
      (input.preapprovalId === null || targetCount !== 1)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Choose one current outside pass.',
      });
    }
  });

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

export type AwaySchedule = z.infer<typeof awayScheduleSchema>;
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
