// Validate aggregate storage, one-record holds, private cases and society-copy releases.
import { z } from 'zod';

const version = z.number().int().min(1).max(2_147_483_647);
const timestamp = z.iso.datetime({ offset: true });
const isoDate = z.iso.date();

export const storageCapacityInputSchema = z
  .object({
    capacityBytes: z.number().int().positive(),
    reviewedOn: isoDate,
  })
  .strict();

export const preservationHoldInputSchema = z
  .object({
    sourceKind: z.enum(['visitor_entry', 'delivery_entry', 'staff_attendance']),
    sourceId: z.uuid(),
    reason: z.string().trim().min(3).max(1000),
    endsOn: isoDate,
    clientRequestId: z.uuid(),
  })
  .strict();

export const preservationHoldExtendInputSchema = z
  .object({
    holdId: z.uuid(),
    newEndDate: isoDate,
    reason: z.string().trim().min(3).max(1000),
    expectedVersion: version,
  })
  .strict();

export const privacyCaseInputSchema = z
  .object({
    caseKind: z.enum(['personal_export', 'erasure', 'directory_protection']),
    subjectType: z.enum(['identity', 'relationship', 'vehicle', 'all']),
    reasonCategory: z
      .enum(['privacy', 'safety', 'accuracy', 'account', 'other'])
      .nullable(),
    narrative: z
      .string()
      .trim()
      .max(4000)
      .nullable()
      .transform((value) => value || null),
    scope: z.record(z.string(), z.unknown()).default({}),
    clientRequestId: z.uuid(),
  })
  .strict();

export const privacyCaseAssignInputSchema = z
  .object({
    caseId: z.uuid(),
    reviewerId: z.uuid(),
    expectedVersion: version,
  })
  .strict();

export const privacyCaseNominateInputSchema = z
  .object({
    caseId: z.uuid(),
    nomineeMembershipId: z.uuid(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const privacyNominationResponseInputSchema = z
  .object({
    nominationId: z.uuid(),
    accept: z.boolean(),
    expectedVersion: version,
  })
  .strict();

export const privacyCaseDecisionInputSchema = z
  .object({
    caseId: z.uuid(),
    outcome: z.enum([
      'approved',
      'partially_approved',
      'refused',
      'withdrawn',
      'delivered',
      'erased',
    ]),
    resolution: z.string().trim().min(3).max(1000),
    expectedVersion: version,
  })
  .strict();

export const exitRequestInputSchema = z
  .object({
    requestId: z.uuid().nullable(),
    recipientName: z.string().trim().min(1).max(120),
    destination: z.string().trim().min(3).max(500),
    scope: z.record(z.string(), z.boolean()).default({}),
    cutoffOn: isoDate,
    authorityReference: z.string().trim().min(3).max(500),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (input) => (input.requestId === null) === (input.expectedVersion === null),
    'Refresh the exit request before editing it.',
  );

export const exitInventoryItemInputSchema = z
  .object({
    sourceKind: z.enum([
      'books',
      'balances',
      'occupancy',
      'membership',
      'register',
      'commitment',
      'decision',
      'contract',
      'asset',
      'document',
    ]),
    sourceId: z.uuid(),
    sourceVersion: z.string().trim().min(1).max(200),
    sourceName: z.string().trim().min(1).max(200),
    bucket: z.string().trim().max(120).nullable(),
    objectPath: z.string().trim().max(500).nullable(),
    byteCount: z.number().int().nonnegative().nullable(),
    checksum: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable(),
    inclusionState: z.enum(['ready', 'missing', 'excluded']),
    exclusionReason: z.string().trim().min(3).max(500).nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((input, context) => {
    if (
      input.inclusionState === 'ready' &&
      (input.byteCount === null ||
        input.checksum === null ||
        input.bucket === null)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['inclusionState'],
        message: 'Ready items need bytes, a SHA-256 checksum and bucket.',
      });
    }
    if (input.inclusionState !== 'ready' && input.exclusionReason === null) {
      context.addIssue({
        code: 'custom',
        path: ['exclusionReason'],
        message: 'Explain missing or excluded items.',
      });
    }
  });

export const exitInventoryInputSchema = z
  .object({
    requestId: z.uuid(),
    items: z.array(exitInventoryItemInputSchema).min(1).max(500),
  })
  .strict();

export const exitInventorySchema = z.array(
  z
    .object({
      id: z.uuid(),
      source_kind: z.string(),
      source_id: z.uuid(),
      source_version: z.string(),
      source_name: z.string(),
      bucket: z.string().nullable(),
      object_path: z.string().nullable(),
      byte_count: z.string().regex(/^\d+$/).nullable(),
      checksum: z.string().nullable(),
      inclusion_state: z.enum(['ready', 'missing', 'excluded']),
      exclusion_reason: z.string().nullable(),
      verified_at: timestamp,
      version,
    })
    .strict(),
);

export const exitReleaseInputSchema = z
  .object({
    requestId: z.uuid(),
    destinationConfirmed: z.boolean().refine((value) => value),
  })
  .strict();

export const exitReleaseRevokeInputSchema = z
  .object({
    releaseId: z.uuid(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const exitCustodianReplaceInputSchema = z
  .object({
    requestId: z.uuid(),
    authorityReference: z.string().trim().min(3).max(500),
    expectedVersion: version,
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const exitReceiptInputSchema = z
  .object({
    releaseId: z.uuid(),
    outcome: z.enum(['verified', 'failed']),
    checksumMatches: z.number().int().nonnegative(),
    acknowledgement: z.string().trim().min(3).max(1000),
  })
  .strict();

export const exitDrillInputSchema = z
  .object({
    triggerKind: z.enum(['monthly_reference', 'quarterly', 'custodian_change']),
    syntheticItemCount: z.number().int().min(1),
    syntheticOriginalBytes: z.number().int().min(1),
    syntheticSavedBytes: z.number().int().min(0),
    outcome: z.enum(['passed', 'failed']),
    discrepancy: z
      .string()
      .trim()
      .max(1000)
      .nullable()
      .transform((value) => value || null),
  })
  .strict()
  .refine(
    (input) => input.syntheticSavedBytes <= input.syntheticOriginalBytes,
    'Synthetic savings cannot exceed the original test size.',
  );

export const contactConsentInputSchema = z
  .object({
    exitRequestId: z.uuid(),
    membershipId: z.uuid(),
    name: z.boolean(),
    unit: z.boolean(),
    phone: z.boolean(),
    email: z.boolean(),
    active: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict();

const snapshotSchema = z
  .object({
    society_id: z.uuid(),
    bucket: z.string(),
    category: z.enum([
      'visitor',
      'delivery',
      'request',
      'tenancy',
      'parking',
      'patrol',
      'metering',
      'vendor',
      'document',
      'community',
      'unknown',
    ]),
    object_count: z.number().int().nonnegative(),
    size_bytes: z.string().regex(/^\d+$/),
    missing_reference_count: z.number().int().nonnegative(),
    measured_on: isoDate,
  })
  .strict();

export const storageSummarySchema = z
  .object({
    society_id: z.uuid().nullable(),
    capacity_bytes: z.string().regex(/^\d+$/).nullable(),
    capacity_reviewed_on: isoDate.nullable(),
    unknown_ownership_count: z.number().int().nonnegative(),
    snapshots: z.array(snapshotSchema),
    threshold_events: z.array(
      z
        .object({
          society_id: z.uuid(),
          measured_on: isoDate,
          threshold_percent: z.union([z.literal(80), z.literal(95)]),
          measured_bytes: z.string().regex(/^\d+$/),
          capacity_bytes: z.string().regex(/^\d+$/),
        })
        .strict(),
    ),
  })
  .strict();

export const preservationHoldSchema = z
  .object({
    id: z.uuid(),
    source_kind: z.enum([
      'visitor_entry',
      'delivery_entry',
      'staff_attendance',
    ]),
    source_id: z.uuid(),
    reason: z.string(),
    starts_on: isoDate,
    ends_on: isoDate,
    extension_count: z.number().int().min(0).max(1),
    status: z.enum(['active', 'released', 'expired']),
    version,
  })
  .strict();

export const privacyWorkspaceSchema = z
  .object({
    cases: z.array(
      z
        .object({
          id: z.uuid(),
          case_kind: z.enum([
            'personal_export',
            'erasure',
            'directory_protection',
          ]),
          subject_type: z.enum(['identity', 'relationship', 'vehicle', 'all']),
          reason_category: z
            .enum(['privacy', 'safety', 'accuracy', 'account', 'other'])
            .nullable(),
          narrative: z.string().nullable(),
          status: z.enum([
            'submitted',
            'reviewing',
            'awaiting_nominee',
            'resolved',
            'closed',
          ]),
          close_outcome: z
            .enum([
              'approved',
              'partially_approved',
              'refused',
              'withdrawn',
              'delivered',
              'erased',
            ])
            .nullable(),
          opened_at: timestamp,
          closed_at: timestamp.nullable(),
          version,
          is_mine: z.boolean(),
        })
        .strict(),
    ),
    nominations: z.array(
      z
        .object({
          id: z.uuid(),
          case_id: z.uuid(),
          status: z.enum(['invited', 'accepted', 'withdrawn', 'revoked']),
          version,
        })
        .strict(),
    ),
  })
  .strict();

export const exitRequestsSchema = z.array(
  z
    .object({
      id: z.uuid(),
      recipient_name: z.string(),
      destination: z.string(),
      scope: z.record(z.string(), z.unknown()),
      cutoff_on: isoDate,
      status: z.enum([
        'draft',
        'prepared',
        'incomplete',
        'released',
        'revoked',
        'acknowledged',
      ]),
      membership_id: z.uuid().nullable(),
      is_custodian: z.boolean(),
      version,
    })
    .strict(),
);

export const exitReleaseSchema = z
  .object({
    id: z.uuid(),
    exit_request_id: z.uuid(),
    recipient_name: z.string(),
    destination: z.string(),
    manifest: z.array(
      z
        .object({
          itemId: z.uuid(),
          sourceVersion: z.string(),
          checksum: z.string(),
          inclusionState: z.string(),
          bucket: z.string().nullable(),
          path: z.string().nullable(),
          byteCount: z.string().nullable(),
          partNumber: z.number().int().min(1).max(500).optional(),
        })
        .strict(),
    ),
    part_count: z.number().int(),
    file_count: z.number().int(),
    byte_count: z.string().regex(/^\d+$/),
    expires_at: timestamp,
  })
  .strict();

export const exitReleaseListSchema = z.array(
  exitReleaseSchema.extend({
    status: z.enum(['released', 'revoked', 'expired', 'acknowledged']),
    has_receipt: z.boolean(),
  }),
);

export type StorageSummary = z.infer<typeof storageSummarySchema>;
export type PreservationHold = z.infer<typeof preservationHoldSchema>;
export type PrivacyWorkspace = z.infer<typeof privacyWorkspaceSchema>;
export type ExitRequest = z.infer<typeof exitRequestsSchema>[number];
export type ExitRelease = z.infer<typeof exitReleaseSchema>;
export type ExitReleaseSummary = z.infer<typeof exitReleaseListSchema>[number];
export type ExitInventoryItem = z.infer<typeof exitInventorySchema>[number];
