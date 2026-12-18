// Validate fixed AMC plan previews and local confirmation dates.
import { z } from 'zod';

const date = z.iso.date();

export const amcServicePlanPreviewInputSchema = z
  .object({
    contractId: z.uuid(),
    firstDueDate: date,
    servicesPerYear: z.number().int().min(1).max(12),
    noticeDays: z.number().int().min(0).max(365),
  })
  .strict();

export const amcServicePlanPreviewSchema = z
  .object({
    contract_id: z.uuid(),
    contract_version: z.iso.datetime({ offset: true }),
    today: date,
    first_due_date: date,
    frequency: z.number().int().min(1).max(12),
    notice_days: z.number().int().min(0).max(365),
    notice_deadline: date,
    dates: z.array(date).min(1).max(100),
    assets: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        warranty_end_date: date.nullable(),
        warranty_overlap: z.boolean(),
        missing_warranty: z.boolean(),
      }),
    ),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.dates.length !== new Set(value.dates).size ||
      value.dates[0] !== value.first_due_date ||
      value.dates.some(
        (item, index) => index > 0 && item <= value.dates[index - 1]!,
      )
    ) {
      context.addIssue({
        code: 'custom',
        path: ['dates'],
        message: 'The generated service dates must be ordered and distinct.',
      });
    }
  });
export type AmcServicePlanPreview = z.infer<typeof amcServicePlanPreviewSchema>;

export const amcServicePlanConfirmInputSchema = z
  .object({
    contractId: z.uuid(),
    firstDueDate: date,
    servicesPerYear: z.number().int().min(1).max(12),
    noticeDays: z.number().int().min(0).max(365),
    dates: z.array(date).min(1).max(100),
    assetIds: z.array(z.uuid()).max(500).default([]),
    contractWide: z.boolean(),
    reason: z.string().trim().max(500).nullable().default(null),
    expectedContractVersion: z.iso.datetime({ offset: true }),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.contractWide === value.assetIds.length > 0) {
      context.addIssue({
        code: 'custom',
        path: ['assetIds'],
        message:
          'Choose a contract-wide service or one or more linked assets, not both.',
      });
    }
    if (
      value.dates.length !== new Set(value.dates).size ||
      value.dates[0] !== value.firstDueDate ||
      value.dates.some(
        (item, index) => index > 0 && item <= value.dates[index - 1]!,
      )
    ) {
      context.addIssue({
        code: 'custom',
        path: ['dates'],
        message: 'Confirm the ordered, distinct preview dates unchanged.',
      });
    }
  });

export const amcServicePlanConfirmSchema = z
  .object({
    plan_id: z.uuid(),
    revision: z.number().int().positive(),
    round_count: z.number().int().positive(),
    stop_count: z.number().int().positive(),
    dates: z.array(date),
  })
  .strict();

export const amcServicePlanReviseInputSchema =
  amcServicePlanConfirmInputSchema.safeExtend({
    planId: z.uuid(),
    reason: z.string().trim().min(1).max(500),
  });

const stopAttemptSchema = z
  .object({
    stopId: z.uuid(),
    workState: z.enum(['attempted', 'partial', 'completed']),
    detail: z.string().trim().max(500).nullable().default(null),
  })
  .strict();

export const amcServiceVisitInputSchema = z
  .object({
    roundId: z.uuid(),
    visitDate: date,
    summary: z.string().trim().min(1).max(2000),
    technician: z.string().trim().min(1).max(120),
    documentPath: z.string().max(500).nullable().default(null),
    stops: z
      .array(stopAttemptSchema)
      .min(1)
      .max(100)
      .refine(
        (stops) =>
          new Set(stops.map(({ stopId }) => stopId)).size === stops.length,
        'A visit can include each stop once.',
      ),
    clientRequestId: z.uuid(),
  })
  .strict();

export const amcServiceAttemptReviewInputSchema = z
  .object({
    attemptId: z.uuid(),
    decision: z.enum(['accepted', 'disputed']),
    reason: z.string().trim().max(500).nullable().default(null),
    responsibleMembershipId: z.uuid().nullable().default(null),
    followUpOn: date.nullable().default(null),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.decision === 'disputed' &&
      (!value.reason || !value.responsibleMembershipId || !value.followUpOn)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['form'],
        message: 'A dispute needs a reason, administrator and follow-up date.',
      });
    }
    if (
      value.decision === 'accepted' &&
      (value.responsibleMembershipId || value.followUpOn)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['form'],
        message: 'Accepted work does not need a follow-up assignment.',
      });
    }
  });

export const amcServiceAttemptReassignInputSchema = z
  .object({
    attemptId: z.uuid(),
    membershipId: z.uuid(),
    followUpOn: date,
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export const amcServiceRoundsSchema = z.array(
  z.object({
    id: z.uuid(),
    plan_id: z.uuid(),
    contract_id: z.uuid(),
    due_date: date,
    round_number: z.number().int().positive(),
    caller_membership_id: z.uuid().nullable(),
    stops: z.array(
      z.object({
        id: z.uuid(),
        asset_id: z.uuid().nullable(),
        scope_label: z.string(),
        attempts: z.array(
          z.object({
            id: z.uuid(),
            visit_id: z.uuid(),
            attempt_number: z.number().int().positive(),
            work_state: z.enum(['attempted', 'partial', 'completed']),
            detail: z.string().nullable(),
            visit_date: date,
            summary: z.string(),
            technician: z.string(),
            decision: z
              .enum(['accepted', 'disputed', 'invalidated'])
              .nullable(),
            responsible_membership_id: z.uuid().nullable(),
            follow_up_on: date.nullable(),
          }),
        ),
      }),
    ),
  }),
);
export type AmcServiceRounds = z.infer<typeof amcServiceRoundsSchema>;
