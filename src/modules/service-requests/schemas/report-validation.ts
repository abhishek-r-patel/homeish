// Validate service-request reports, targets and daily-round results.

import { z } from 'zod';
import { serviceRequestPrioritySchema } from './validation';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const nullableNumber = z.number().nullable();
const reportRowSchema = z.object({
  logged: z.number().int(),
  resolved: z.number().int(),
  avg_days: nullableNumber,
});
const targetDays = z.number().int().min(1).max(365);

export const serviceRequestTargetsInputSchema = z
  .object({
    categoryId: uuid,
    targets: z
      .object({
        critical: targetDays,
        high: targetDays,
        medium: targetDays,
        low: targetDays,
      })
      .strict()
      .nullable(),
  })
  .strict();

export const serviceRequestTargetSchema = z.object({
  category_id: uuid,
  priority: serviceRequestPrioritySchema,
  target_days: z.number().int(),
});

export const serviceRequestReportSchema = z.object({
  from_month: z.string(),
  totals: z.object({
    logged: z.number().int(),
    rejected: z.number().int(),
    resolved: z.number().int(),
    with_target: z.number().int(),
    on_time: z.number().int(),
    avg_days: nullableNumber,
  }),
  by_category: z.array(reportRowSchema.extend({ category: z.string() })),
  by_priority: z.array(
    reportRowSchema.extend({ priority: serviceRequestPrioritySchema }),
  ),
  by_month: z.array(
    reportRowSchema.extend({
      month: z.string(),
      closing_backlog: z.number().int(),
    }),
  ),
  open_load: z.array(
    z.object({ assignee: z.string().nullable(), open: z.number().int() }),
  ),
  unassigned_open: z.number().int(),
  repeats: z
    .array(
      z.object({
        category: z.string(),
        unit_number: z.string(),
        count: z.number().int(),
      }),
    )
    .nullable(),
  feedback: z.object({
    rated: z.number().int(),
    avg_overall: nullableNumber,
    avg_quality: nullableNumber,
    avg_speed: nullableNumber,
    avg_behaviour: nullableNumber,
    follow_up_needed: z.number().int(),
  }),
  comments: z
    .array(
      z.object({
        request_id: uuid,
        category: z.string(),
        rating: z.number().int(),
        comment: z.string(),
        follow_up: z.enum(['needed', 'done']).nullable(),
        closed_at: timestamp.nullable(),
      }),
    )
    .nullable(),
});

export const serviceRequestInspectionPointSchema = z.object({
  id: uuid,
  name: z.string(),
  location_note: z.string().nullable(),
  sort_order: z.number().int(),
  active: z.boolean(),
  updated_at: timestamp,
  area_id: uuid.nullable().optional(),
  area_label: z.string().nullable().optional(),
  expected_time: z.string().nullable().optional(),
  self_recheck_allowed: z.boolean().optional().default(false),
  version: z.number().int().positive().optional().default(1),
  missed: z.boolean().optional().default(false),
  open_issues: z
    .array(
      z.object({
        id: uuid,
        root_check_id: uuid,
        check_date: z.iso.date(),
        note: z.string().nullable(),
      }),
    )
    .optional()
    .default([]),
});
export const serviceRequestRoundsTodaySchema = z.object({
  check_date: z.iso.date(),
  areas: z
    .array(z.object({ id: uuid, label: z.string() }))
    .optional()
    .default([]),
  points: z.array(
    serviceRequestInspectionPointSchema.extend({
      check: z
        .object({
          result: z.enum(['ok', 'issue']),
          note: z.string().nullable(),
          request_id: uuid.nullable(),
          checked_by_name: z.string().nullable(),
          created_at: timestamp,
        })
        .nullable(),
    }),
  ),
});
export const serviceRequestRoundCheckSchema = z.object({
  id: uuid,
  point_id: uuid,
  check_date: z.iso.date(),
  result: z.enum(['ok', 'issue']),
  request_id: uuid.nullable(),
});
export const serviceRequestRoundsReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  totals: z.object({
    checks: z.number().int(),
    ok: z.number().int(),
    issues: z.number().int(),
    ok_pct: nullableNumber,
  }),
  points: z.array(
    z.object({
      point_id: uuid,
      name: z.string(),
      checks: z.number().int(),
      issues: z.number().int(),
    }),
  ),
});
export const serviceRequestIntakeOptionsSchema = z.object({
  categories: z.array(z.object({ id: uuid, name: z.string() })),
  open_common_requests: z.array(
    z.object({
      id: uuid,
      category: z.string(),
      summary: z.string(),
      created_at: timestamp,
    }),
  ),
});
export const serviceRequestInspectionPointInputSchema = z
  .object({
    id: uuid.nullable(),
    name: z.string().trim().min(1).max(120),
    locationNote: z.string().trim().max(200).nullable(),
    sortOrder: z.number().int().min(0).max(9999),
    active: z.boolean(),
    areaId: uuid.nullable().default(null),
    expectedTime: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .nullable()
      .default(null),
    selfRecheckAllowed: z.boolean().default(false),
    expectedVersion: z.number().int().positive().nullable().default(null),
  })
  .strict()
  .refine((value) => (value.id === null) === (value.expectedVersion === null), {
    message: 'Reload the check point before saving.',
    path: ['form'],
  });
export const serviceRequestRoundCheckInputSchema = z
  .object({
    pointId: uuid,
    result: z.enum(['ok', 'issue']),
    note: z.string().trim().max(500).nullable(),
    action: z.enum(['none', 'raise', 'link']),
    categoryId: uuid.nullable(),
    priority: serviceRequestPrioritySchema.nullable(),
    linkRequestId: uuid.nullable(),
    clientRequestId: uuid,
    issueAction: z.enum(['new', 'same']).default('new'),
    rootIssueId: uuid.nullable().default(null),
  })
  .strict()
  .superRefine((input, context) => {
    const issue = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });
    if (input.result === 'issue' && !input.note) {
      issue('note', 'Describe the issue.');
    }
    if (input.result === 'ok' && input.action !== 'none') {
      issue('action', 'Only an Issue can raise or link a request.');
    }
    if ((input.action === 'raise') !== (input.categoryId !== null)) {
      issue('categoryId', 'Choose a category to raise a request.');
    }
    if ((input.action === 'link') !== (input.linkRequestId !== null)) {
      issue('linkRequestId', 'Choose an open request to link.');
    }
    if (input.priority !== null && input.action !== 'raise') {
      issue('priority', 'Priority applies only to a raised request.');
    }
    if (
      input.result === 'issue' &&
      (input.issueAction === 'same') !== (input.rootIssueId !== null)
    ) {
      issue('rootIssueId', 'Choose an unresolved issue or start a new one.');
    }
    if (input.result === 'ok' && input.rootIssueId !== null) {
      issue('rootIssueId', 'Only an issue can reuse an unresolved problem.');
    }
  });

export const serviceRequestUnresolvedInspectionSchema = z.object({
  issue_id: uuid,
  status: z.enum(['open', 'resolved']),
  root_check_id: uuid,
  point_id: uuid,
  point_name: z.string(),
  area_label: z.string().nullable(),
  check_date: z.iso.date(),
  note: z.string().nullable(),
  self_recheck_allowed: z.boolean(),
  observations: z.number().int().nonnegative(),
  pending_recheck: z
    .object({
      id: uuid,
      due_at: timestamp.nullable(),
      duty_occurrence_id: uuid.nullable(),
      duty_attempt: z.number().int().nullable(),
    })
    .nullable(),
  rechecks: z.array(
    z.object({
      id: uuid,
      sequence: z.number().int().positive(),
      result: z.enum(['pending', 'pass', 'fail']),
      reason: z.string().nullable(),
      fixer_description: z.string().nullable(),
      checked_at: timestamp.nullable(),
      due_at: timestamp.nullable(),
      independence_mode: z.enum(['independent', 'self']),
    }),
  ),
});

export const serviceRequestUnresolvedInspectionsSchema = z.array(
  serviceRequestUnresolvedInspectionSchema,
);

export const serviceRequestRecheckInputSchema = z
  .object({
    issueId: uuid,
    recheckId: uuid.nullable(),
    result: z.enum(['pass', 'fail']),
    fixerDescription: z.string().trim().max(200).nullable(),
    reason: z.string().trim().min(1).max(500),
    independenceConfirmed: z.boolean(),
    clientRequestId: uuid,
  })
  .strict();

export const serviceRequestRecheckSchema = z.object({
  id: uuid,
  issue_id: uuid,
  sequence: z.number().int().positive(),
  result: z.enum(['pending', 'pass', 'fail']),
  reason: z.string().nullable(),
  checked_at: timestamp.nullable(),
});

export type ServiceRequestReport = z.infer<typeof serviceRequestReportSchema>;
export type ServiceRequestRoundsToday = z.infer<
  typeof serviceRequestRoundsTodaySchema
>;
export type ServiceRequestRoundsReport = z.infer<
  typeof serviceRequestRoundsReportSchema
>;
export type ServiceRequestIntakeOptions = z.infer<
  typeof serviceRequestIntakeOptionsSchema
>;
export type ServiceRequestTarget = z.infer<typeof serviceRequestTargetSchema>;
export type ServiceRequestUnresolvedInspection = z.infer<
  typeof serviceRequestUnresolvedInspectionSchema
>;
