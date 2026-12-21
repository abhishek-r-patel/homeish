// Validate bounded gate history, sharing, corrections and report inputs.
import { z } from 'zod';

const timestamp = z.iso.datetime({ offset: true });
const isoDate = z.iso.date();
const version = z.number().int().nonnegative();
const sourceKind = z.enum(['visitor', 'delivery', 'staff', 'helper']);

export const gateEventSchema = z
  .object({
    id: z.uuid(),
    societyId: z.uuid(),
    unitId: z.uuid(),
    unitNumber: z.string(),
    sourceKind,
    sourceId: z.uuid(),
    factKind: z.enum([
      'request',
      'decision',
      'entered',
      'exited',
      'left_without_entering',
      'received',
      'refused',
      'timeout',
      'collected',
    ]),
    outcome: z.enum([
      'pending',
      'approved',
      'denied',
      'expired',
      'entered',
      'exited',
      'left_at_gate',
      'received',
      'collected',
      'refused',
      'not_recorded',
    ]),
    occurredAt: timestamp,
    actorName: z.string().nullable(),
    decisionMakerName: z.string().nullable(),
    guardName: z.string().nullable(),
    subjectName: z.string().nullable(),
  })
  .strict();

export const gateListInputSchema = z
  .object({
    unitId: z.uuid().nullable(),
    from: timestamp,
    to: timestamp,
    sourceKind: sourceKind.nullable(),
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).max(10000).default(0),
  })
  .strict()
  .refine(
    ({ from, to }) =>
      Date.parse(to) >= Date.parse(from) &&
      Date.parse(to) - Date.parse(from) <= 366 * 24 * 60 * 60 * 1000,
    'Choose one year or less.',
  );

export const gateShareInputSchema = z
  .object({
    unitId: z.uuid(),
    recipientMembershipId: z.uuid(),
    startsOn: isoDate,
    endsOn: isoDate,
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    ({ startsOn, endsOn }) =>
      endsOn >= startsOn &&
      Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${startsOn}T00:00:00Z`) <=
        365 * 24 * 60 * 60 * 1000,
    'Choose a valid range of at most one year.',
  );

export const gateShareSchema = z
  .object({
    id: z.uuid(),
    unitId: z.uuid(),
    unitNumber: z.string(),
    recipientMembershipId: z.uuid(),
    recipientName: z.string().nullable(),
    startsOn: isoDate,
    endsOn: isoDate,
    status: z.enum(['active', 'revoked', 'expired']),
    version: version.refine((value) => value > 0),
    isRecipient: z.boolean(),
  })
  .strict();

export const gateShareRevokeSchema = z
  .object({
    shareId: z.uuid(),
    expectedVersion: version.refine((value) => value > 0),
  })
  .strict();

export const gateCorrectionInputSchema = z
  .object({
    eventId: z.uuid(),
    reason: z.string().trim().min(3).max(1000),
  })
  .strict();

export const gateCorrectionDecisionSchema = z
  .object({
    correctionId: z.uuid(),
    accept: z.boolean(),
    resolution: z.string().trim().min(3).max(1000),
    expectedVersion: version.refine((value) => value > 0),
  })
  .strict();

export const gateCorrectionSchema = z
  .object({
    id: z.uuid(),
    eventId: z.uuid(),
    unitId: z.uuid(),
    reason: z.string(),
    resolution: z.string().nullable(),
    status: z.enum(['pending', 'accepted', 'rejected']),
    version: version.refine((value) => value > 0),
  })
  .strict();

export const gateSummarySchema = z
  .object({
    days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
    current: z.object({
      events: z.number().int().nonnegative(),
      requests: z.number().int().nonnegative(),
      entries: z.number().int().nonnegative(),
      refusals: z.number().int().nonnegative(),
      unanswered: z.number().int().nonnegative(),
      notRecorded: z.number().int().nonnegative(),
      meanDecisionMinutes: z.number().nullable(),
    }),
    previous: z.object({
      events: z.number().int().nonnegative(),
      requests: z.number().int().nonnegative(),
      entries: z.number().int().nonnegative(),
      refusals: z.number().int().nonnegative(),
      unanswered: z.number().int().nonnegative(),
      notRecorded: z.number().int().nonnegative(),
      meanDecisionMinutes: z.number().nullable(),
    }),
    bySource: z.array(
      z.object({
        label: sourceKind,
        current: z.number().int().nonnegative(),
        previous: z.number().int().nonnegative(),
      }),
    ),
    byGuard: z.array(
      z.object({
        label: z.string(),
        current: z.number().int().nonnegative(),
        previous: z.number().int().nonnegative(),
      }),
    ),
  })
  .strict();

export const gateReportInputSchema = z
  .object({
    purpose: z.string().trim().min(3).max(500),
    from: isoDate,
    to: isoDate,
    sourceKind: sourceKind.nullable(),
  })
  .strict()
  .refine(
    ({ from, to }) =>
      to >= from &&
      Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) <=
        30 * 24 * 60 * 60 * 1000,
    'Choose at most 31 local dates.',
  );

export const gateReportSchema = z
  .object({
    auditId: z.uuid(),
    rows: z.array(
      z
        .object({
          occurredAt: timestamp,
          unitNumber: z.string(),
          sourceKind,
          factKind: z.string(),
          outcome: z.string(),
          decisionMaker: z.string().nullable(),
          guard: z.string().nullable(),
        })
        .strict(),
    ),
  })
  .strict();

export const gateReportPreferenceSchema = z
  .object({
    enabled: z.boolean(),
    version,
  })
  .strict();

export const gateReportPreferenceInputSchema = gateReportPreferenceSchema
  .extend({
    expectedVersion: version,
  })
  .omit({ version: true });

export type GateActivityEvent = z.infer<typeof gateEventSchema>;
export type GateActivityShare = z.infer<typeof gateShareSchema>;
export type GateCorrection = z.infer<typeof gateCorrectionSchema>;
export const gateShareCandidateSchema = z
  .object({
    membershipId: z.uuid(),
    name: z.string().nullable(),
    relationship: z.enum(['family', 'owner']),
  })
  .strict();

export const gateDelegationInputSchema = z
  .object({
    unitId: z.uuid(),
    ownerMembershipId: z.uuid(),
    active: z.boolean(),
    expectedVersion: version,
    clientRequestId: z.uuid(),
  })
  .strict();

export const gateDelegationSchema = z
  .object({
    id: z.uuid(),
    unitId: z.uuid(),
    unitNumber: z.string(),
    tenantMembershipId: z.uuid(),
    tenantName: z.string().nullable(),
    ownerMembershipId: z.uuid(),
    ownerName: z.string().nullable(),
    status: z.enum(['active', 'revoked']),
    version: version.refine((value) => value > 0),
  })
  .strict();

export type GateActivityDelegation = z.infer<typeof gateDelegationSchema>;
