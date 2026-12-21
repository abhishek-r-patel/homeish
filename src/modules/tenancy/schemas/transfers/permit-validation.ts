// Validate renovation permit terms, worker passes, inspections and settlement.
import { z } from 'zod';

const timestamp = z.iso.datetime({ offset: true });
const version = z.number().int().min(1).max(2_147_483_647);
const nullableUuid = z.uuid().nullable();
export const permitEvidencePathSchema = z
  .string()
  .max(500)
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/permits\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f-]+\.(pdf|jpg|png)$/,
  );

export const permitPayerSchema = z
  .object({
    membershipId: z.uuid(),
    amountPaise: z.number().int().min(0).max(100_000_000_000),
  })
  .strict();
export const permitWorkerSchema = z
  .object({
    id: nullableUuid,
    name: z.string().trim().min(1).max(120),
    trade: z.string().trim().min(1).max(120),
    active: z.boolean(),
  })
  .strict();
export const permitProposeInputSchema = z
  .object({
    applicationId: z.uuid(),
    scope: z.string().trim().min(1).max(2000),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    allowedStartTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    allowedEndTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    allowedWeekdays: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .max(7)
      .refine((values) => new Set(values).size === values.length, {
        message: 'Choose each work day once.',
      }),
    excludedDates: z.array(z.iso.date()).max(366).default([]),
    debrisTerms: z.string().trim().min(1).max(1000),
    restrictions: z.string().trim().max(2000).nullable(),
    payerShares: z.array(permitPayerSchema).max(20),
    ownerNotificationReference: z.string().trim().max(160).nullable(),
    workEvidenceReference: z.string().trim().min(1).max(500),
    tenantScheduleConfirmed: z.boolean(),
    workers: z.array(permitWorkerSchema).min(1).max(20),
    beforeInspectionPassed: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine((value) => value.startsOn <= value.endsOn, {
    path: ['endsOn'],
    message: 'End date must be on or after the start date.',
  })
  .refine((value) => value.allowedStartTime < value.allowedEndTime, {
    path: ['allowedEndTime'],
    message: 'End time must be after start time.',
  });
export const permitDecisionInputSchema = z
  .object({
    permitId: z.uuid(),
    expectedVersion: version,
    decision: z.enum(['approved', 'refused']),
    reason: z.string().trim().min(1).max(1000).nullable(),
  })
  .strict()
  .refine(
    (value) =>
      value.decision === 'approved' ||
      (value.reason !== null && value.reason.length > 0),
    { path: ['reason'], message: 'Add a refusal reason.' },
  );
export const permitConfirmationInputSchema = z
  .object({
    permitId: z.uuid(),
    expectedVersion: version,
    decisionKind: z.enum(['payer', 'tenant_schedule', 'owner_notification']),
    accepted: z.boolean().default(true),
    outsideReference: z.string().trim().max(160).nullable(),
  })
  .strict();
export const permitChangeInputSchema = z
  .object({
    permitId: z.uuid(),
    expectedVersion: version,
    action: z.enum(['suspend', 'resume', 'extend', 'exception', 'roster']),
    reason: z.string().trim().min(1).max(1000),
    startsOn: z.iso.date().nullable(),
    endsOn: z.iso.date().nullable(),
    allowedStartTime: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .nullable(),
    allowedEndTime: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .nullable(),
    workers: z.array(permitWorkerSchema).max(20).nullable(),
  })
  .strict();
export const permitPassBatchInputSchema = z
  .object({
    permitId: z.uuid(),
    visitDate: z.iso.date(),
    workerIds: z.array(z.uuid()).min(1).max(20),
    expectedVersion: version,
    clientRequestId: z.uuid(),
  })
  .strict();
export const permitInspectionInputSchema = z
  .object({
    permitId: z.uuid(),
    phase: z.enum(['before', 'after', 'recheck']),
    result: z.enum(['passed', 'issue', 'not_started']),
    notes: z.string().trim().min(1).max(2000),
    evidencePath: permitEvidencePathSchema.nullable(),
    assignedMembershipId: nullableUuid,
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (value) => value.result === 'not_started' || Boolean(value.evidencePath),
    {
      path: ['evidencePath'],
      message: 'Attach relevant common-area evidence.',
    },
  );
export const permitDisputeInputSchema = z
  .object({
    permitId: z.uuid(),
    expectedVersion: version,
    summary: z.string().trim().min(1).max(2000),
    evidencePath: permitEvidencePathSchema.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const permitDisputeResolveInputSchema = z
  .object({
    disputeId: z.uuid(),
    expectedVersion: version,
    outcome: z.string().trim().min(1).max(2000),
  })
  .strict();
export const permitCloseInputSchema = z
  .object({
    permitId: z.uuid(),
    expectedVersion: version,
    outcome: z.string().trim().min(1).max(1000),
  })
  .strict();
export const permitDepositInputSchema = z
  .object({
    permitId: z.uuid(),
    kind: z.enum(['receipt', 'refund', 'retention']),
    amountPaise: z.number().int().min(1).max(100_000_000_000),
    effectiveOn: z.iso.date(),
    externalReference: z.string().trim().min(1).max(160),
    reason: z.string().trim().min(1).max(1000).nullable(),
    evidencePath: permitEvidencePathSchema.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (value) =>
      value.kind !== 'retention' ||
      (value.reason !== null && value.evidencePath !== null),
    {
      path: ['reason'],
      message: 'Add a reason and authorisation evidence for retention.',
    },
  );

export const permitSchema = z
  .object({
    id: z.uuid(),
    application_id: z.uuid(),
    unit_id: z.uuid(),
    unit_number: z.string(),
    applicant_membership_id: z.uuid(),
    scope: z.string(),
    starts_on: z.iso.date(),
    ends_on: z.iso.date(),
    allowed_start_time: z.string(),
    allowed_end_time: z.string(),
    allowed_weekdays: z.array(z.number().int().min(1).max(7)),
    excluded_dates: z.array(z.iso.date()),
    debris_terms: z.string(),
    restrictions: z.string().nullable(),
    status: z.enum([
      'proposed',
      'approved',
      'suspended',
      'expired',
      'closed',
      'refused',
    ]),
    version,
    can_manage: z.boolean(),
    can_confirm: z.boolean(),
    payer_confirmed: z.boolean(),
    owner_notified: z.boolean(),
    tenant_schedule_confirmed: z.boolean(),
    before_inspection_passed: z.boolean(),
    work_closed: z.boolean(),
    held_paise: z.string().regex(/^-?\d+$/),
    disputed_paise: z.string().regex(/^\d+$/),
    workers: z.array(
      z
        .object({
          id: z.uuid(),
          name: z.string(),
          trade: z.string(),
          active: z.boolean(),
          version,
        })
        .strict(),
    ),
    visits: z.array(
      z
        .object({
          id: z.uuid(),
          worker_id: z.uuid(),
          approval_id: nullableUuid,
          visit_on: z.iso.date(),
          code: z.string().nullable(),
          state: z.enum(['ready', 'inside', 'checked_out', 'invalidated']),
          checked_in_at: timestamp.nullable(),
          checked_out_at: timestamp.nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export const permitWorkspaceSchema = z
  .object({
    today: z.iso.date(),
    visitor_enabled: z.boolean(),
    can_manage: z.boolean(),
    can_apply: z.boolean(),
    can_write: z.boolean(),
    households: z.array(
      z
        .object({
          membership_id: z.uuid(),
          unit_id: z.uuid(),
          name: z.string(),
          relationship: z.enum(['owner', 'tenant']),
        })
        .strict(),
    ),
    permits: z.array(permitSchema),
  })
  .strict();
export const permitInspectionSchema = z
  .object({
    id: z.uuid(),
    permit_id: z.uuid(),
    phase: z.enum(['before', 'after', 'recheck']),
    result: z.enum(['passed', 'issue', 'not_started']),
    notes: z.string(),
    evidence_path: permitEvidencePathSchema.nullable(),
    assigned_membership_id: nullableUuid,
    created_at: timestamp,
  })
  .strict();
export const permitDisputeSchema = z
  .object({
    id: z.uuid(),
    permit_id: z.uuid(),
    summary: z.string(),
    evidence_path: permitEvidencePathSchema.nullable(),
    outcome: z.string().nullable(),
    status: z.enum(['open', 'resolved']),
    version,
    created_at: timestamp,
    resolved_at: timestamp.nullable(),
  })
  .strict();
export const permitDepositEventSchema = z
  .object({
    id: z.uuid(),
    permit_id: z.uuid(),
    kind: z.enum(['receipt', 'refund', 'retention']),
    amount_paise: z.string(),
    effective_on: z.iso.date(),
    external_reference: z.string(),
    reason: z.string().nullable(),
    evidence_path: permitEvidencePathSchema.nullable(),
    created_at: timestamp,
  })
  .strict();
export const permitOutcomeWorkspaceSchema = z
  .object({
    can_manage: z.boolean(),
    can_inspect: z.boolean(),
    can_dispute: z.boolean(),
    my_membership_id: z.uuid().nullable(),
    supervisors: z.array(
      z
        .object({
          membership_id: z.uuid(),
          name: z.string(),
        })
        .strict(),
    ),
    permits: z.array(
      z
        .object({
          id: z.uuid(),
          unit_number: z.string(),
          scope: z.string(),
          status: z.enum([
            'proposed',
            'approved',
            'suspended',
            'expired',
            'closed',
            'refused',
          ]),
          version,
          work_closed: z.boolean(),
          held_paise: z.string(),
          disputed_paise: z.string(),
          inspections: z.array(permitInspectionSchema),
          disputes: z.array(permitDisputeSchema),
          deposit_events: z.array(permitDepositEventSchema),
        })
        .strict(),
    ),
  })
  .strict();
export type Permit = z.infer<typeof permitSchema>;
export type PermitWorkspace = z.infer<typeof permitWorkspaceSchema>;
export type PermitOutcomeWorkspace = z.infer<
  typeof permitOutcomeWorkspaceSchema
>;
