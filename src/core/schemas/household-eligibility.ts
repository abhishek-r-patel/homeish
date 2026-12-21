// Validate private adult declarations and dated owner-residence decisions.
import { z } from 'zod';

const version = z.number().int().nonnegative();
const timestamp = z.iso.datetime({ offset: true });
const isoDate = z.iso.date();

export const adultDeclarationInputSchema = z
  .object({
    active: z.boolean(),
    expectedVersion: version,
    clientRequestId: z.uuid(),
  })
  .strict();

export const adultDeclarationSchema = z
  .object({
    membershipId: z.uuid(),
    declared: z.boolean(),
    declaredAt: timestamp.nullable(),
    version,
  })
  .strict();

export const ownerResidenceInputSchema = z
  .object({
    occupantLinkId: z.uuid(),
    proposedState: z.enum(['resident', 'off_site']),
    effectiveOn: isoDate,
    evidenceReference: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .transform((value) => value || null),
    clientRequestId: z.uuid(),
  })
  .strict();

export const ownerResidenceDecisionInputSchema = z
  .object({
    occupantLinkId: z.uuid(),
    state: z.enum(['resident', 'off_site']),
    effectiveOn: isoDate,
    evidenceReference: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .transform((value) => value || null),
    expectedVersion: version,
  })
  .strict();

export const ownerResidenceReportInputSchema = z
  .object({
    occupantLinkId: z.uuid(),
    reason: z.string().trim().min(3).max(500),
    expectedVersion: version,
  })
  .strict();

export const ownerResidenceLinkSchema = z
  .object({
    occupantLinkId: z.uuid(),
    unitId: z.uuid(),
    unitNumber: z.string(),
    membershipId: z.uuid(),
    ownerName: z.string().nullable(),
    isMine: z.boolean(),
    startedOn: isoDate,
    state: z.enum(['pending', 'resident', 'off_site', 'disputed']).nullable(),
    proposedState: z.enum(['resident', 'off_site']).nullable(),
    effectiveOn: isoDate.nullable(),
    version,
    decidedAt: timestamp.nullable(),
  })
  .strict();

export type AdultDeclaration = z.infer<typeof adultDeclarationSchema>;
export type OwnerResidenceLink = z.infer<typeof ownerResidenceLinkSchema>;
export const householdFlatEligibilitySchema = z
  .object({
    membershipId: z.uuid(),
    unitId: z.uuid(),
    relationship: z.enum(['owner', 'tenant', 'family']),
    isAdult: z.boolean(),
    canRead: z.boolean(),
    canShare: z.boolean(),
    canDelegate: z.boolean(),
    delegated: z.boolean(),
    residenceState: z
      .enum(['pending', 'resident', 'off_site', 'disputed'])
      .nullable(),
    residenceVersion: version,
    eligibleFrom: isoDate,
  })
  .strict()
  .nullable();
