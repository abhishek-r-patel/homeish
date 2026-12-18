// Validate P69 Duty settings, people and database responses.
import { z } from 'zod';

const workweekSchema = z
  .array(z.number().int().min(1).max(7))
  .min(1)
  .max(7)
  .refine((days) => new Set(days).size === days.length, {
    message: 'Choose each day only once.',
  });

export const dutySettingsInputSchema = z
  .object({
    enabled: z.boolean(),
    workweek: workweekSchema,
    dueTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    sharedProofView: z.boolean(),
    expectedVersion: z.number().int().min(0),
    clientRequestId: z.string().uuid(),
  })
  .strict();

export const dutySettingsSchema = z
  .object({
    enabled: z.boolean(),
    workweek: workweekSchema,
    due_time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    shared_proof_view: z.boolean(),
    version: z.number().int().min(0),
    last_complete_day: z.string().nullable().optional(),
    last_refresh_at: z
      .string()
      .datetime({ offset: true })
      .nullable()
      .optional(),
    replayed: z.boolean().optional(),
  })
  .strict();

export const dutyPersonSchema = z
  .object({
    id: z.string().uuid(),
    kind: z.enum(['membership', 'roster']),
    name: z.string().trim().min(1).max(120),
    roles: z
      .array(z.enum(['admin', 'committee', 'guard', 'hk_supervisor']))
      .min(1),
  })
  .strict();

export const dutyPeopleSchema = z.array(dutyPersonSchema);

const localDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const localTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const holidayPolicySchema = z.enum(['keep', 'skip', 'earlier', 'later']);
const scheduleRangeSchema = {
  startDate: localDateSchema,
  endDate: localDateSchema.nullable(),
  holiday: holidayPolicySchema,
};

export const dutyShiftSchema = z
  .object({
    key: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    label: z.string().trim().min(1).max(80),
    startTime: localTimeSchema,
    dueTime: localTimeSchema,
  })
  .strict();

export const dutyScheduleSchema = z
  .discriminatedUnion('kind', [
    z
      .object({
        kind: z.literal('one_off'),
        ...scheduleRangeSchema,
      })
      .strict(),
    z
      .object({
        kind: z.literal('interval'),
        ...scheduleRangeSchema,
        intervalDays: z.number().int().min(1).max(365),
      })
      .strict(),
    z
      .object({
        kind: z.literal('weekdays'),
        ...scheduleRangeSchema,
        weekdays: workweekSchema,
        dueTime: localTimeSchema,
      })
      .strict(),
    z
      .object({
        kind: z.literal('shifts'),
        ...scheduleRangeSchema,
        weekdays: workweekSchema,
        shifts: z.array(dutyShiftSchema).min(1).max(8),
      })
      .strict()
      .refine(
        (value) =>
          new Set(value.shifts.map((shift) => shift.key)).size ===
          value.shifts.length,
        { message: 'Shift names must be unique.', path: ['shifts'] },
      ),
    z
      .object({
        kind: z.literal('monthly'),
        ...scheduleRangeSchema,
        everyMonths: z.union([
          z.literal(1),
          z.literal(3),
          z.literal(6),
          z.literal(12),
        ]),
        dayRule: z
          .object({
            type: z.literal('calendar_day'),
            day: z.number().int().min(1).max(31),
            invalid: z.enum(['last_day', 'skip']),
          })
          .strict()
          .or(
            z
              .object({
                type: z.literal('working_day'),
                ordinal: z.number().int().min(1).max(31).or(z.literal('last')),
                invalid: z.literal('skip'),
              })
              .strict(),
          ),
        dueTime: localTimeSchema,
      })
      .strict(),
  ])
  .refine(
    (value) =>
      value.endDate === null ||
      Date.parse(value.endDate) >= Date.parse(value.startDate),
    {
      message: 'End date must be on or after the start date.',
      path: ['endDate'],
    },
  );

const personChoiceSchema = z
  .object({
    kind: z.enum(['membership', 'roster']),
    id: z.string().uuid(),
  })
  .strict();

export const dutySeriesInputSchema = z
  .object({
    id: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1).max(120),
    location: z.string().trim().min(1).max(120).nullable(),
    instructions: z.string().trim().min(1).max(1000),
    schedule: dutyScheduleSchema,
    worker: personChoiceSchema,
    backup: personChoiceSchema.nullable(),
    reviewerMembershipId: z.string().uuid().nullable(),
    coverMode: z.enum(['manual', 'automatic']),
    proofRule: z.enum(['none', 'optional', 'required']),
    reviewMode: z.enum(['review', 'simple']),
    expectedRevision: z.number().int().min(0),
    clientRequestId: z.string().uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.reviewMode === 'review' && !value.reviewerMembershipId) {
      context.addIssue({
        code: 'custom',
        path: ['reviewerMembershipId'],
        message: 'Choose an independent reviewer.',
      });
    }
    if (value.coverMode === 'automatic' && !value.backup) {
      context.addIssue({
        code: 'custom',
        path: ['backup'],
        message: 'Automatic cover needs a named backup.',
      });
    }
  });

export const dutyExceptionInputSchema = z
  .object({
    kind: z.enum([
      'holiday',
      'worker_absence',
      'series_pause',
      'society_pause',
    ]),
    startDate: localDateSchema,
    endDate: localDateSchema,
    worker: personChoiceSchema.nullable(),
    seriesId: z.string().uuid().nullable(),
    label: z.string().trim().min(1).max(120).nullable(),
    clientRequestId: z.string().uuid(),
  })
  .strict()
  .refine((value) => value.endDate >= value.startDate, {
    message: 'End date must be on or after the start date.',
    path: ['endDate'],
  });

export const dutySchedulePreviewSchema = z.array(
  z
    .object({
      nominalDate: z.string(),
      effectiveDate: z.string(),
      shiftKey: z.string().min(1).max(80),
      dueTime: localTimeSchema,
    })
    .strict(),
);

export const dutySeriesResultSchema = z
  .object({
    id: z.string().uuid(),
    revision: z.number().int().min(1),
    replayed: z.boolean(),
  })
  .strict();

export const dutyExceptionResultSchema = z
  .object({
    id: z.string().uuid(),
    active: z.boolean(),
    replayed: z.boolean(),
  })
  .strict();

export const dutyGenerationResultSchema = z
  .object({
    created: z.number().int().min(0),
    considered: z.number().int().min(0),
    skipped: z.number().int().min(0),
    batches: z.number().int().min(0),
    through: z.string(),
  })
  .strict();

export const dutyGuardUnlockInputSchema = z
  .object({
    pin: z.string().regex(/^[0-9]{4,6}$/),
  })
  .strict();

export const dutyProofPrepareInputSchema = z
  .object({
    occurrenceId: z.string().uuid(),
    contentType: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .max(5 * 1024 * 1024),
    submissionRequestId: z.string().uuid(),
    preparationRequestId: z.string().uuid(),
  })
  .strict();

export const dutyProofVerifyInputSchema = z
  .object({
    fileId: z.string().uuid(),
  })
  .strict();

export const dutyProofViewInputSchema = z
  .object({
    fileId: z.string().uuid(),
    pin: z
      .string()
      .regex(/^[0-9]{4,6}$/)
      .nullable(),
  })
  .strict();

export const dutyProofPreparationSchema = z
  .object({
    id: z.string().uuid(),
    path: z.string().min(1).max(500),
    content_type: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
    size_bytes: z
      .number()
      .int()
      .min(1)
      .max(5 * 1024 * 1024),
  })
  .strict();

export const dutyProofVerificationSchema = dutyProofPreparationSchema
  .omit({ content_type: true, size_bytes: true })
  .extend({ verified: z.literal(true) })
  .strict();

export const dutyProofAuthorizationSchema = z
  .object({
    path: z.string().min(1).max(500),
    content_type: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
    size_bytes: z
      .number()
      .int()
      .min(1)
      .max(5 * 1024 * 1024),
  })
  .strict();

const sourceKindSchema = z.enum(['inspection', 'contract', 'inventory']);

export const dutySourceRuleInputSchema = z
  .object({
    sourceKind: sourceKindSchema,
    enabled: z.boolean(),
    includeExisting: z.boolean(),
    leadDays: z.number().int().min(1).max(365),
    deadlineDays: z.number().int().min(0).max(365),
    workingDays: z.number().int().min(1).max(30),
    worker: personChoiceSchema,
    backup: personChoiceSchema.nullable(),
    reviewerMembershipId: z.string().uuid().nullable(),
    coverMode: z.enum(['manual', 'automatic']),
    proofRule: z.enum(['none', 'optional', 'required']),
    reviewMode: z.enum(['review', 'simple']),
    expectedVersion: z.number().int().min(0),
    clientRequestId: z.string().uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.deadlineDays > value.leadDays) {
      context.addIssue({
        code: 'custom',
        path: ['deadlineDays'],
        message: 'The deadline cannot be before the review window.',
      });
    }
    if (value.coverMode === 'automatic' && !value.backup) {
      context.addIssue({
        code: 'custom',
        path: ['backup'],
        message: 'Automatic cover needs a named backup.',
      });
    }
    if (value.reviewMode === 'review' && !value.reviewerMembershipId) {
      context.addIssue({
        code: 'custom',
        path: ['reviewerMembershipId'],
        message: 'Choose an independent reviewer.',
      });
    }
  });

export const dutySourcePreviewInputSchema = z
  .object({
    sourceKind: sourceKindSchema,
    includeExisting: z.boolean(),
    baselineAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const dutySourceRuleResultSchema = z
  .object({
    source_kind: sourceKindSchema,
    enabled: z.boolean(),
    include_existing: z.boolean(),
    version: z.number().int().min(1),
    replayed: z.boolean(),
  })
  .strict();

export const dutySourcePreviewSchema = z
  .object({
    source_kind: sourceKindSchema,
    matches: z.number().int().min(0),
    include_existing: z.boolean(),
  })
  .strict();

export const dutySummaryRowSchema = z
  .object({
    due_date_ist: z.string(),
    outcome: z.enum([
      'assigned',
      'in_progress',
      'blocked',
      'submitted',
      'rework',
      'closed_on_time',
      'closed_late',
      'waived',
      'cancelled',
    ]),
    count: z.number().int().min(0),
  })
  .strict();

export const dutyQueueItemSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().min(1).max(120),
    location: z.string().max(120).nullable(),
    due_at: z.string().datetime({ offset: true }),
    nominal_date: z.string(),
    shift_key: z.string(),
    state: z.enum([
      'assigned',
      'in_progress',
      'blocked',
      'submitted',
      'rework',
      'closed',
      'waived',
      'cancelled',
    ]),
    attempt: z.number().int().min(1),
    revision: z.number().int().min(1),
    overdue: z.boolean(),
    worker_name: z.string().nullable(),
    can_work: z.boolean(),
    can_review: z.boolean(),
    source_kind: z.enum(['inspection', 'contract', 'inventory']).nullable(),
  })
  .strict();

export const dutyEventSchema = z
  .object({
    id: z.number().int(),
    kind: z.string(),
    from_state: z.string().nullable(),
    to_state: z.string().nullable(),
    attempt: z.number().int(),
    reason: z.string().nullable(),
    note: z.string().nullable(),
    created_at: z.string().datetime({ offset: true }),
  })
  .strict();

export const dutyFileViewSchema = z
  .object({
    id: z.string().uuid(),
    content_type: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
    size_bytes: z.number().int(),
    verified: z.boolean(),
    deleted: z.boolean(),
    expired: z.boolean(),
  })
  .strict();

export const dutyInspectionRecheckSchema = z
  .object({
    occurrence_id: z.string().uuid(),
    status: z.enum(['pending', 'pass', 'fail']),
    due_at: z.string().datetime({ offset: true }).nullable(),
    late: z.boolean(),
    issue_id: z.string().uuid(),
    linked_staff: z.boolean(),
  })
  .strict();

export const dutyDetailSchema = z
  .object({
    id: z.string().uuid(),
    series_id: z.string().uuid(),
    society_id: z.string().uuid(),
    occurrence_key: z.string(),
    nominal_date: z.string(),
    shift_key: z.string(),
    due_at: z.string().datetime({ offset: true }),
    state: dutyQueueItemSchema.shape.state,
    hold_reason: z.string().nullable(),
    review_on: z.string().nullable(),
    attempt: z.number().int(),
    revision: z.number().int(),
    submitted_at: z.string().datetime({ offset: true }).nullable(),
    terminal_at: z.string().datetime({ offset: true }).nullable(),
    can_work: z.boolean(),
    can_review: z.boolean(),
    series: z
      .object({
        id: z.string().uuid(),
        title: z.string(),
        location: z.string().nullable(),
        instructions: z.string(),
        proof_rule: z.enum(['none', 'optional', 'required']),
        review_mode: z.enum(['review', 'simple']),
        source_kind: z.enum(['inspection', 'contract', 'inventory']).nullable(),
      })
      .strict(),
    events: z.array(dutyEventSchema),
    files: z.array(dutyFileViewSchema),
    inspection_recheck: dutyInspectionRecheckSchema
      .omit({ occurrence_id: true })
      .nullable()
      .optional(),
  })
  .passthrough();

export const dutyChangeInputSchema = z
  .object({
    occurrenceId: z.string().uuid(),
    action: z.enum([
      'start',
      'block',
      'resume',
      'submit',
      'accept',
      'return',
      'waive',
      'cancel',
      'reopen',
      'reassign',
      'resolve_hold',
    ]),
    note: z.string().trim().min(1).max(500).nullable(),
    reviewOn: localDateSchema.nullable(),
    worker: personChoiceSchema.nullable(),
    expectedRevision: z.number().int().min(1),
    independenceConfirmed: z.boolean().default(false),
    clientRequestId: z.string().uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      [
        'block',
        'submit',
        'return',
        'waive',
        'cancel',
        'reopen',
        'resolve_hold',
      ].includes(value.action) &&
      !value.note
    ) {
      context.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'Add the required reason or completion note.',
      });
    }
    if (value.action === 'block' && !value.reviewOn) {
      context.addIssue({
        code: 'custom',
        path: ['reviewOn'],
        message: 'Choose the next review date.',
      });
    }
    if (value.action === 'reassign' && !value.worker) {
      context.addIssue({
        code: 'custom',
        path: ['worker'],
        message: 'Choose the replacement worker.',
      });
    }
  });

export const dutyOccurrenceResultSchema = z
  .object({
    id: z.string().uuid(),
    state: z.enum([
      'assigned',
      'in_progress',
      'blocked',
      'submitted',
      'rework',
      'closed',
      'waived',
      'cancelled',
    ]),
    revision: z.number().int().min(1),
    attempt: z.number().int().min(1),
    due_at: z.string().datetime({ offset: true }),
    submitted_at: z.string().datetime({ offset: true }).nullable(),
    accepted_submission_at: z.string().datetime({ offset: true }).nullable(),
    terminal_at: z.string().datetime({ offset: true }).nullable(),
    replayed: z.boolean(),
  })
  .strict();

export type DutySettings = z.infer<typeof dutySettingsSchema>;
export type DutyPerson = z.infer<typeof dutyPersonSchema>;
export type DutySchedule = z.infer<typeof dutyScheduleSchema>;
export type DutySeriesInput = z.infer<typeof dutySeriesInputSchema>;
export type DutyExceptionInput = z.infer<typeof dutyExceptionInputSchema>;
export type DutyChangeInput = z.infer<typeof dutyChangeInputSchema>;
export type DutySourceRuleInput = z.infer<typeof dutySourceRuleInputSchema>;
export type DutyQueueItem = z.infer<typeof dutyQueueItemSchema>;
export type DutyDetail = z.infer<typeof dutyDetailSchema>;
