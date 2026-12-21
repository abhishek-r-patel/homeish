// Validate operational utility resources, assigned field logs, imports and seasonal findings.
import { z } from 'zod';
import { METERING_REASON_MIN, METERING_REASON_MAX } from './validation';

export const METERING_RESOURCE_KINDS = [
  'water',
  'tanker',
  'electricity',
  'diesel',
  'generator_output',
  'solar',
  'treatment',
  'waste',
  'outage',
] as const;
export const METERING_RESOURCE_SOURCE_KINDS = [
  'meter',
  'receipt',
  'supplier',
  'manual',
  'system',
] as const;
export const METERING_RESOURCE_UNITS = [
  'litre',
  'kilolitre',
  'kwh',
  'hour',
  'kilogram',
  'tonne',
] as const;
export const METERING_RESOURCE_ENTRY_KINDS = [
  'level',
  'supply',
  'receipt',
  'interruption',
  'consumption',
  'generation',
  'treatment',
  'waste',
] as const;
export const METERING_MEASUREMENT_MODES = [
  'instant',
  'interval',
  'cumulative',
  'event',
] as const;
export const METERING_THRESHOLD_KINDS = [
  'manual',
  'absolute',
  'percentage',
] as const;
export const METERING_SEASONAL_KINDS = [
  'summer',
  'monsoon',
  'supplies',
  'tank',
  'pest',
  'safety',
] as const;

const decimal = z
  .string()
  .trim()
  .max(40)
  .regex(/^\d{1,11}(?:\.\d{1,3})?$/, 'Enter a nonnegative 3-decimal value.');
const optionalReference = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable();
const version = z.number().int().min(0).max(2_147_483_647);
const timestamp = z.iso.datetime({ offset: true });
const isoDate = z.iso.date();

export const meteringResourceInputSchema = z
  .object({
    resourceId: z.uuid().nullable(),
    label: z.string().trim().min(1).max(80),
    site: z.string().trim().min(1).max(80),
    resourceKind: z.enum(METERING_RESOURCE_KINDS),
    sourceKind: z.enum(METERING_RESOURCE_SOURCE_KINDS),
    unit: z.enum(METERING_RESOURCE_UNITS),
    tankCapacity: decimal.nullable(),
    thresholdKind: z.enum(METERING_THRESHOLD_KINDS),
    thresholdValue: decimal.nullable(),
    sourceReference: optionalReference(),
    active: z.boolean(),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((input, context) => {
    if ((input.resourceId === null) !== (input.expectedVersion === null)) {
      context.addIssue({
        code: 'custom',
        path: ['expectedVersion'],
        message: 'Refresh the resource before editing it.',
      });
    }
    if (
      (input.tankCapacity !== null &&
        !['litre', 'kilolitre'].includes(input.unit)) ||
      (input.resourceKind === 'water' &&
        Number(input.tankCapacity ?? 0) <= 0 &&
        input.tankCapacity !== null)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['tankCapacity'],
        message: 'Tank capacity needs a positive litre or kilolitre value.',
      });
    }
    if (
      (input.thresholdKind === 'manual') !==
      (input.thresholdValue === null)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['thresholdValue'],
        message:
          'Manual comparison has no threshold; absolute and percentage rules need one.',
      });
    }
    if (
      input.thresholdKind === 'percentage' &&
      input.thresholdValue !== null &&
      (Number(input.thresholdValue) <= 0 || Number(input.thresholdValue) > 100)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['thresholdValue'],
        message: 'Percentage tolerance must be above 0 and at most 100.',
      });
    }
  });

export const meteringResourceAssignmentInputSchema = z
  .object({
    resourceId: z.uuid(),
    assigneeId: z.uuid(),
    scopeRole: z.enum(['guard', 'hk_supervisor']),
    active: z.boolean(),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const meteringResourceLogInputSchema = z
  .object({
    resourceId: z.uuid(),
    entryKind: z.enum(METERING_RESOURCE_ENTRY_KINDS),
    measurementMode: z.enum(METERING_MEASUREMENT_MODES),
    quantity: decimal,
    occurredAt: timestamp,
    reference: optionalReference(),
    evidenceReference: optionalReference(500),
    resetReason: z
      .string()
      .trim()
      .max(METERING_REASON_MAX)
      .transform((value) => value || null)
      .nullable(),
    sourceReadingId: z.uuid().nullable(),
    supplierReference: optionalReference(),
    supersedesLogId: z.uuid().nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (input) =>
      input.resetReason === null ||
      input.resetReason.length >= METERING_REASON_MIN,
    {
      path: ['resetReason'],
      message: `Give a reset reason of at least ${METERING_REASON_MIN} characters.`,
    },
  )
  .superRefine((input, context) => {
    if (input.resetReason !== null && input.evidenceReference === null) {
      context.addIssue({
        code: 'custom',
        path: ['evidenceReference'],
        message: 'Add evidence for the reset baseline.',
      });
    }
  });

export const meteringResourceReviewInputSchema = z.discriminatedUnion(
  'decision',
  [
    z
      .object({
        logId: z.uuid(),
        decision: z.literal('confirm'),
        reason: optionalReference(500),
        expectedVersion: version,
      })
      .strict(),
    z
      .object({
        logId: z.uuid(),
        decision: z.literal('return'),
        reason: z.string().trim().min(3).max(500),
        expectedVersion: version,
      })
      .strict(),
  ],
);

export const meteringResourceImportRowSchema = z
  .object({
    rowNumber: z.number().int().positive(),
    resourceId: z.uuid(),
    source: z.string().min(1).max(80),
    occurredAt: timestamp,
    entryKind: z.enum(METERING_RESOURCE_ENTRY_KINDS),
    measurementMode: z.enum(METERING_MEASUREMENT_MODES),
    quantity: decimal,
    unit: z.enum(METERING_RESOURCE_UNITS),
    reference: optionalReference(),
    evidenceReference: optionalReference(500),
    resetReason: z.string().trim().max(METERING_REASON_MAX).nullable(),
    supplierReference: optionalReference(),
  })
  .strict();

export const meteringResourceImportConfirmSchema = z
  .object({
    rows: z.array(meteringResourceImportRowSchema).min(1).max(500),
    previewedAt: timestamp,
    clientRequestId: z.uuid(),
  })
  .strict();

export const meteringSeasonalTemplateInputSchema = z
  .object({
    templateId: z.uuid().nullable(),
    templateKind: z.enum(METERING_SEASONAL_KINDS),
    title: z.string().trim().min(1).max(120),
    instructions: z.string().trim().min(1).max(2000),
    active: z.boolean(),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (input) => (input.templateId === null) === (input.expectedVersion === null),
    'Refresh the template before editing it.',
  );

export const meteringSeasonalCheckInputSchema = z
  .object({
    templateId: z.uuid(),
    resourceId: z.uuid().nullable(),
    assigneeId: z.uuid(),
    dueDate: isoDate,
    linkedDutyOccurrenceId: z.uuid().nullable(),
    linkedRepairId: z.uuid().nullable(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const meteringFindingSubmitInputSchema = z
  .object({
    checkId: z.uuid(),
    result: z.enum(['clear', 'needs_followup']),
    note: z.string().trim().min(3).max(2000),
    evidenceReference: z.string().trim().min(1).max(500),
    clientRequestId: z.uuid(),
  })
  .strict();

export const meteringFindingReviewInputSchema = z.discriminatedUnion(
  'decision',
  [
    z
      .object({
        findingId: z.uuid(),
        decision: z.literal('confirm'),
        reason: optionalReference(500),
      })
      .strict(),
    z
      .object({
        findingId: z.uuid(),
        decision: z.literal('return'),
        reason: z.string().trim().min(3).max(500),
      })
      .strict(),
  ],
);

const resourceSchema = z
  .object({
    id: z.uuid(),
    label: z.string(),
    site: z.string(),
    resource_kind: z.enum(METERING_RESOURCE_KINDS),
    source_kind: z.enum(METERING_RESOURCE_SOURCE_KINDS),
    unit: z.enum(METERING_RESOURCE_UNITS),
    tank_capacity: decimal.nullable(),
    threshold_kind: z.enum(METERING_THRESHOLD_KINDS),
    threshold_value: decimal.nullable(),
    source_reference: z.string().nullable(),
    active: z.boolean(),
    version: z.number().int().positive(),
  })
  .strict();

const assignmentSchema = z
  .object({
    id: z.uuid(),
    resource_id: z.uuid(),
    assignee_id: z.uuid(),
    scope_role: z.enum(['guard', 'hk_supervisor']),
    active: z.boolean(),
    version: z.number().int().positive(),
  })
  .strict();

const workerSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    role: z.enum(['guard', 'hk_supervisor']),
  })
  .strict();

const commonReadingSchema = z
  .object({
    id: z.uuid(),
    meter_label: z.string(),
    reading_value: decimal,
    reading_date: isoDate,
  })
  .strict();

const logSchema = z
  .object({
    id: z.uuid(),
    resource_id: z.uuid(),
    resource_label: z.string(),
    site: z.string(),
    resource_unit: z.enum(METERING_RESOURCE_UNITS),
    entry_kind: z.enum(METERING_RESOURCE_ENTRY_KINDS),
    measurement_mode: z.enum(METERING_MEASUREMENT_MODES),
    quantity: decimal,
    occurred_at: timestamp,
    local_date: isoDate,
    status: z.enum(['submitted', 'confirmed', 'returned', 'superseded']),
    reference: z.string().nullable(),
    evidence_reference: z.string().nullable(),
    reset_reason: z.string().nullable(),
    source_reading_id: z.uuid().nullable(),
    supplier_reference: z.string().nullable(),
    supersedes_log_id: z.uuid().nullable(),
    review_version: version,
    created_by: z.uuid(),
    created_at: timestamp,
  })
  .strict();

const seasonalTemplateSchema = z
  .object({
    id: z.uuid(),
    template_kind: z.enum(METERING_SEASONAL_KINDS),
    title: z.string(),
    instructions: z.string(),
    active: z.boolean(),
    version: z.number().int().positive(),
  })
  .strict();

const seasonalCheckSchema = z
  .object({
    id: z.uuid(),
    template_id: z.uuid(),
    resource_id: z.uuid().nullable(),
    assignee_id: z.uuid(),
    title: z.string(),
    instructions: z.string(),
    due_date: isoDate,
    status: z.enum([
      'assigned',
      'submitted',
      'returned',
      'closed',
      'cancelled',
    ]),
    linked_duty_occurrence_id: z.uuid().nullable(),
    linked_repair_id: z.uuid().nullable(),
    version: z.number().int().positive(),
  })
  .strict();

const findingSchema = z
  .object({
    id: z.uuid(),
    check_id: z.uuid(),
    submitted_by: z.uuid(),
    result: z.enum(['clear', 'needs_followup']),
    note: z.string(),
    evidence_reference: z.string().nullable(),
    status: z.enum(['submitted', 'confirmed', 'returned']),
    review_reason: z.string().nullable(),
    created_at: timestamp,
  })
  .strict();

export const meteringResourceRegistrySchema = z
  .object({
    can_manage: z.boolean(),
    roles: z.array(z.enum(['admin', 'committee', 'guard', 'hk_supervisor'])),
    resources: z.array(resourceSchema),
    assignments: z.array(assignmentSchema),
    workers: z.array(workerSchema),
    common_readings: z.array(commonReadingSchema),
  })
  .strict();
export const meteringResourceLogsSchema = z
  .object({
    can_review: z.boolean(),
    logs: z.array(logSchema),
  })
  .strict();
export const meteringSeasonalWorkspaceSchema = z
  .object({
    can_manage: z.boolean(),
    templates: z.array(seasonalTemplateSchema),
    checks: z.array(seasonalCheckSchema),
    findings: z.array(findingSchema),
  })
  .strict();

export type MeteringResourceKind = z.infer<
  typeof resourceSchema
>['resource_kind'];
export type MeteringResourceUnit = z.infer<typeof resourceSchema>['unit'];
export type MeteringResource = z.infer<typeof resourceSchema>;
export type MeteringResourceAssignment = z.infer<typeof assignmentSchema>;
export type MeteringResourceLog = z.infer<typeof logSchema>;
export type MeteringResourceRegistry = z.infer<
  typeof meteringResourceRegistrySchema
>;
export type MeteringResourceLogs = z.infer<typeof meteringResourceLogsSchema>;
export type MeteringResourceImportRow = z.infer<
  typeof meteringResourceImportRowSchema
>;
export type MeteringSeasonalTemplate = z.infer<typeof seasonalTemplateSchema>;
export type MeteringSeasonalCheck = z.infer<typeof seasonalCheckSchema>;
export type MeteringFinding = z.infer<typeof findingSchema>;
export type MeteringSeasonalWorkspace = z.infer<
  typeof meteringSeasonalWorkspaceSchema
>;
export type MeteringResourceWorkspace = MeteringResourceRegistry &
  MeteringResourceLogs &
  MeteringSeasonalWorkspace;
