// Validate P70 custody forms and role-specific read shapes.
import { z } from 'zod';
import { uuid } from './delivery';

export const receivePackageSchema = z
  .object({
    entryId: uuid,
    reference: z.string().trim().min(3).max(24),
    condition: z.string().trim().min(1).max(120),
    deskId: uuid,
    shelfId: uuid,
    expectedVersion: z.number().int().nonnegative(),
    clientRequestId: uuid,
  })
  .strict();

export const pickupVerifySchema = z
  .object({
    deskId: uuid,
    unitId: uuid,
    number: z.string().regex(/^[0-9]{6}$/),
    entryId: uuid.nullable().optional(),
  })
  .strict();

export const pickupConfirmSchema = z
  .object({
    handle: z.string().min(32).max(128),
    referenceChecked: z.literal(true),
    collectorId: uuid.nullable(),
    otherName: z.string().trim().max(120).nullable(),
    clientRequestId: uuid,
  })
  .strict()
  .refine(
    (value) =>
      value.collectorId !== null ||
      (value.otherName !== null && value.otherName.length > 0),
    { message: 'Choose a collector or enter the helper name.', path: ['form'] },
  );

export const helperWindowSchema = z
  .object({
    entryId: uuid,
    endsAt: z.iso.datetime({ offset: true }).nullable(),
    clientRequestId: uuid,
  })
  .strict();

export const packageReasonSchema = z
  .object({
    entryId: uuid,
    reason: z.string().trim().min(1).max(500),
    clientRequestId: uuid,
  })
  .strict();

export const custodyStateSchema = z
  .object({ cutoverAt: z.string().nullable(), version: z.number().int() })
  .strict();

export const locationSchema = z
  .object({
    id: uuid,
    name: z.string().min(1).max(60),
    version: z.number().int().positive(),
    shelves: z
      .array(
        z
          .object({
            id: uuid,
            name: z.string().min(1).max(60),
            version: z.number().int().positive(),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();

export const householdPackageSchema = z
  .object({
    id: uuid,
    company: z.string(),
    deliveryType: z.enum(['food', 'parcel', 'grocery', 'other']),
    status: z.string(),
    reference: z.string().nullable(),
    receivedAt: z.string().nullable(),
    deskId: uuid.nullable(),
    shelfId: uuid.nullable(),
    deskName: z.string().nullable(),
    shelfName: z.string().nullable(),
    pickupNumber: z
      .string()
      .regex(/^[0-9]{6}$/)
      .nullable(),
    generation: z.number().int().positive().nullable(),
    helperEndsAt: z.string().nullable(),
    collectedAt: z.string().nullable(),
    collectorName: z.string().nullable(),
    version: z.number().int().nonnegative(),
    cases: z
      .array(
        z
          .object({
            id: uuid,
            kind: z.enum([
              'damage',
              'return',
              'disposal',
              'issue',
              'loss',
              'count_missing',
              'count_extra',
            ]),
            state: z.enum(['open', 'investigating', 'resolved']),
            version: z.number().int().positive(),
            summary: z.string().nullable(),
            damageFileId: uuid.nullable(),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();

export type HouseholdPackage = z.infer<typeof householdPackageSchema>;
export type DeliveryLocation = z.infer<typeof locationSchema>;

export const pickupVerificationSchema = z
  .object({
    valid: z.literal(true),
    entryId: uuid,
    unitId: uuid,
    reference: z.string(),
    shelfId: uuid,
    version: z.number().int().nonnegative(),
    generation: z.number().int().positive(),
    handle: z.string(),
    expiresAt: z.string(),
    helperActive: z.boolean(),
    members: z.array(
      z.object({ id: uuid, name: z.string().min(1).max(120) }).strict(),
    ),
  })
  .strict();

export type PickupVerification = z.infer<typeof pickupVerificationSchema>;

export const custodySummarySchema = z
  .object({
    cutoverAt: z.string().nullable(),
    stock: z.array(
      z
        .object({
          desk: z.string(),
          total: z.number().int(),
          overdue: z.number().int(),
          under24h: z.number().int(),
          under72h: z.number().int(),
          over72h: z.number().int(),
        })
        .strict(),
    ),
    flow: z.array(
      z
        .object({
          date: z.string(),
          desk: z.string(),
          metric: z.string(),
          value: z.number().int(),
        })
        .strict(),
    ),
    pickup: z
      .object({
        collected: z.number().int(),
        meanMinutes: z.number().nullable(),
      })
      .strict(),
  })
  .strict();

export const gateBriefingSchema = z
  .object({
    identified: z.literal(true),
    named: z.boolean(),
    counts: z
      .object({
        expectedNow: z.number().int(),
        laterToday: z.number().int(),
        parcelsWaiting: z.number().int(),
        overdue: z.number().int(),
      })
      .strict(),
    arrivals: z.array(
      z
        .object({
          kind: z.enum(['visitor', 'delivery']),
          name: z.string(),
          unit: z.string(),
          startsAt: z.string(),
          endsAt: z.string(),
        })
        .strict(),
    ),
  })
  .strict();

export type CustodySummary = z.infer<typeof custodySummarySchema>;
