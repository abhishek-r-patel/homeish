// Validate versioned repair agreements, work, checks and source evidence.
import { z } from 'zod';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const clientRequestId = uuid;
const reason = z.string().trim().min(2).max(1000);
const responsibility = z.enum(['private', 'society', 'contract', 'disputed']);

export const repairTriageInputSchema = z
  .object({
    requestId: uuid,
    responsibility,
    reason,
    parentRepairId: uuid.nullable().default(null),
    expectedRequestVersion: timestamp,
    clientRequestId,
  })
  .strict();

export const repairReportLinkInputSchema = z
  .object({
    repairId: uuid,
    requestId: uuid,
    reason: z.string().trim().min(2).max(500),
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict();

export const repairInviteInputSchema = z
  .object({
    repairId: uuid,
    occupancyId: uuid,
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict();

export const repairFamilyPermissionInputSchema = z
  .object({
    repairId: uuid,
    participantId: uuid,
    active: z.boolean(),
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict();

export const repairEstimateInputSchema = z
  .object({
    repairId: uuid,
    payer: responsibility,
    scope: z.string().trim().min(2).max(2000),
    labourPaise: z.number().int().nonnegative(),
    materialCeilingPaise: z.number().int().nonnegative(),
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict()
  .refine(
    ({ labourPaise, materialCeilingPaise }) =>
      labourPaise + materialCeilingPaise <= 999999999999999,
    { path: ['materialCeilingPaise'], message: 'The estimate is too large.' },
  );

export const repairEstimateAnswerInputSchema = z
  .object({
    repairId: uuid,
    estimateId: uuid,
    decision: z.enum(['accepted', 'refused']),
    reason: z.string().trim().max(1000).nullable().default(null),
    adultDeclaration: z.boolean(),
    expectedVersion: z.number().int().positive(),
    expectedRevision: z.number().int().positive(),
    clientRequestId,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.decision === 'refused' && (value.reason?.length ?? 0) < 2) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Give a reason for refusing the estimate.',
      });
    }
  });

export const repairStageInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    checkpointRequired: z.boolean(),
    finalRequired: z.boolean(),
  })
  .strict();

export const repairStagesInputSchema = z
  .object({
    repairId: uuid,
    stages: z.array(repairStageInputSchema).min(1).max(30),
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict()
  .superRefine((value, context) => {
    const finals = value.stages.flatMap((stage, index) =>
      stage.finalRequired ? [index] : [],
    );
    if (
      finals.length !== 1 ||
      finals[0] !== value.stages.length - 1 ||
      value.stages.some(
        (stage) => stage.finalRequired && !stage.checkpointRequired,
      )
    ) {
      context.addIssue({
        code: 'custom',
        path: ['stages'],
        message: 'The last stage must contain the only mandatory final check.',
      });
    }
  });

export const repairVisitInputSchema = z
  .object({
    repairId: uuid,
    stageId: uuid,
    proposedFrom: timestamp,
    proposedTo: timestamp,
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict()
  .refine(({ proposedFrom, proposedTo }) => proposedTo > proposedFrom, {
    path: ['proposedTo'],
    message: 'The visit end must follow its start.',
  });

export const repairVisitConfirmInputSchema = z
  .object({
    visitId: uuid,
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict();

export const repairVisitPassInputSchema = z
  .object({
    visitId: uuid,
    visitorName: z.string().trim().min(2).max(120),
    vehicleNo: z.string().trim().max(20).nullable().default(null),
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict();

export const repairStageSubmitInputSchema = z
  .object({
    stageId: uuid,
    workNote: z.string().trim().min(2).max(1000),
    evidenceReference: z.string().trim().max(500).nullable().default(null),
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict();

export const repairCheckInputSchema = z
  .object({
    attemptId: uuid,
    result: z.enum(['pass', 'fail']),
    defects: z.string().trim().max(1000).nullable().default(null),
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.result === 'fail' && (value.defects?.length ?? 0) < 2) {
      context.addIssue({
        code: 'custom',
        path: ['defects'],
        message: 'Describe the defects before failing a check.',
      });
    }
    if (value.result === 'pass' && value.defects !== null) {
      context.addIssue({
        code: 'custom',
        path: ['defects'],
        message: 'A passed check has no defects.',
      });
    }
  });

export const repairStockInputSchema = z
  .object({
    repairId: uuid,
    itemId: uuid,
    kind: z.enum(['out', 'in', 'adjustment']),
    quantity: z
      .number()
      .refine((value) => value !== 0, 'Enter a non-zero quantity.'),
    effectiveDate: z.iso.date(),
    vendor: z.string().trim().max(120).nullable().default(null),
    purpose: z.string().trim().max(500).nullable().default(null),
    costPaise: z.number().int().nonnegative().nullable().default(null),
    originalIssueTransactionId: uuid.nullable().default(null),
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.kind !== 'adjustment' && value.quantity < 0) {
      context.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: 'Issue and return quantities must be positive.',
      });
    }
    if ((value.kind === 'in') !== (value.originalIssueTransactionId !== null)) {
      context.addIssue({
        code: 'custom',
        path: ['originalIssueTransactionId'],
        message: 'Returns must identify their original repair issue.',
      });
    }
  });

export const repairCostInputSchema = z
  .object({
    repairId: uuid,
    kind: z.enum(['labour', 'contractor_parts']),
    description: z.string().trim().min(2).max(500),
    amountPaise: z.number().int().nonnegative().nullable(),
    evidenceReference: z.string().trim().max(500).nullable().default(null),
    effectiveDate: z.iso.date(),
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict();

export const repairEndUnverifiedInputSchema = z
  .object({
    repairId: uuid,
    reason,
    contactEvidence: z.string().trim().max(1000).nullable().default(null),
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict();

export const repairSourceLinkInputSchema = z
  .object({
    repairId: uuid,
    sourceKind: z.enum(['amc_stop', 'vendor_order_line']),
    sourceId: uuid,
    invoiceAllocationId: uuid.nullable().default(null),
    expectedVersion: z.number().int().positive(),
    clientRequestId,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.sourceKind === 'amc_stop' && value.invoiceAllocationId !== null) {
      context.addIssue({
        code: 'custom',
        path: ['invoiceAllocationId'],
        message: 'An AMC stop does not carry vendor invoice evidence.',
      });
    }
  });

const participantSchema = z
  .object({
    id: uuid,
    occupancy_id: uuid,
    membership_id: uuid,
    kind: z.enum(['original', 'invited']),
    relationship: z.string(),
    name: z.string().nullable(),
    family_permission: z.boolean(),
  })
  .strict();

const estimateSchema = z
  .object({
    id: uuid,
    revision: z.number().int().positive(),
    payer: responsibility,
    scope: z.string(),
    labour_paise: z.number().int().nonnegative(),
    material_ceiling_paise: z.number().int().nonnegative(),
    total_paise: z.number().int().nonnegative(),
    state: z.enum(['awaiting_answer', 'accepted', 'refused', 'superseded']),
    proposed_at: timestamp,
  })
  .strict();

const stageSchema = z
  .object({
    id: uuid,
    ordinal: z.number().int().positive(),
    title: z.string(),
    checkpoint_required: z.boolean(),
    final_required: z.boolean(),
    state: z.enum(['planned', 'active', 'submitted', 'passed', 'failed']),
  })
  .strict();

const visitSchema = z
  .object({
    id: uuid,
    stage_id: uuid,
    proposed_from: timestamp,
    proposed_to: timestamp,
    state: z.enum(['proposed', 'confirmed', 'cancelled', 'completed']),
    attempt_number: z.number().int().positive(),
    pass_approval_id: uuid.nullable(),
  })
  .strict();

const sourceSchema = z
  .object({
    id: uuid,
    source_kind: z.enum(['amc_stop', 'vendor_order_line']),
    source_id: uuid,
    title: z.string(),
    source_available: z.boolean(),
    source_changed: z.boolean(),
    invoice_available: z.boolean(),
    invoice_changed: z.boolean(),
    invoice_number: z.string().nullable(),
    invoice_amount_paise: z.number().int().positive().nullable(),
  })
  .strict();

export const repairDetailSchema = z
  .object({
    id: uuid,
    responsibility: responsibility,
    state: z.enum([
      'diagnosis',
      'planning',
      'awaiting_acceptance',
      'active',
      'awaiting_check',
      'unverified',
      'closed',
      'cancelled',
    ]),
    version: z.number().int().positive(),
    current_estimate_revision: z.number().int().nonnegative(),
    primary_request_id: uuid,
    warranty_terms: z.string().nullable(),
    warranty_end_date: z.iso.date().nullable(),
    linked_reports: z.array(
      z
        .object({
          id: uuid,
          request_id: uuid,
          audience: z.enum(['private', 'common']),
        })
        .strict(),
    ),
    participants: z.array(participantSchema),
    estimates: z.array(estimateSchema),
    stages: z.array(stageSchema),
    visits: z.array(visitSchema),
    attempts: z.array(
      z
        .object({
          id: uuid,
          stage_id: uuid,
          attempt_number: z.number().int().positive(),
          submitted_by: uuid,
          submitted_at: timestamp,
          work_note: z.string(),
          evidence_reference: z.string().nullable(),
          check_state: z.enum(['pending', 'pass', 'fail']),
        })
        .strict(),
    ),
    checks: z.array(
      z
        .object({
          attempt_id: uuid,
          result: z.enum(['pass', 'fail']),
          defects: z.string().nullable(),
          verifier_id: uuid,
          verifier_kind: z.enum(['participant', 'admin', 'supervisor']),
          checked_at: timestamp,
        })
        .strict(),
    ),
    stock: z.array(
      z
        .object({
          id: uuid,
          link_kind: z.enum(['issue', 'return', 'adjustment']),
          item_name: z.string(),
          quantity: z.number(),
          unit_of_measure: z.string(),
          effective_date: z.iso.date(),
        })
        .strict(),
    ),
    costs: z.array(
      z
        .object({
          id: uuid,
          kind: z.enum(['labour', 'contractor_parts']),
          description: z.string(),
          amount_paise: z.number().int().nonnegative().nullable(),
          evidence_reference: z.string().nullable(),
          effective_date: z.iso.date(),
        })
        .strict(),
    ),
    sources: z.array(sourceSchema),
    events: z.array(
      z
        .object({
          id: uuid,
          event_type: z.string(),
          actor_id: uuid.nullable(),
          actor_name: z.string().nullable(),
          note: z.string().nullable(),
          data: z.record(z.string(), z.unknown()),
          created_at: timestamp,
        })
        .strict(),
    ),
  })
  .strict();

export const repairCheckQueueSchema = z.array(
  z
    .object({
      repair_id: uuid,
      attempt_id: uuid,
      stage_id: uuid,
      stage: z.string(),
      attempt_number: z.number().int().positive(),
      final_required: z.boolean(),
      work_note: z.string(),
      evidence_reference: z.string().nullable(),
      submitted_by_name: z.string().nullable(),
      submitted_by: uuid,
      submitted_at: timestamp,
      version: z.number().int().positive(),
    })
    .strict(),
);

export const repairSourceChoicesSchema = z
  .object({
    amc: z.array(
      z
        .object({
          id: uuid,
          title: z.string(),
          contract: z.string(),
        })
        .strict(),
    ),
    vendor_lines: z.array(
      z
        .object({
          id: uuid,
          title: z.string(),
          order_number: z.string(),
          invoices: z.array(
            z
              .object({
                allocation_id: uuid,
                invoice_number: z.string(),
                amount_paise: z.number().int().positive(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
  })
  .strict();

export type RepairDetail = z.infer<typeof repairDetailSchema>;
export type RepairCheckQueueItem = z.infer<
  typeof repairCheckQueueSchema.element
>;
