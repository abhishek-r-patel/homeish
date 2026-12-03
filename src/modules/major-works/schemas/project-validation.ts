// Validate P50 project, status, budget and spend-tag inputs.
import { z } from 'zod';
import {
  nonnegativeRupeesSchema,
  rupeesSchema,
} from '@/modules/billing/schemas/validation';
import { EXPENSE_REPAIR_FORECAST_CATEGORIES } from '@/modules/expense/schemas/repair-forecast-validation';
import {
  timestamp,
  optionalDate,
  optionalUuid,
  optionalText,
} from './validation-primitives';

export const DEFAULT_MAJOR_WORKS_SETTINGS = {
  consent_method: 'poll',
};
export const majorWorksSettingsSchema = z
  .object({
    consent_method: z.enum(['poll', 'admin_recorded']).optional(),
  })
  .strict();

export const MAJOR_WORKS_PRIORITIES = [
  'low',
  'medium',
  'high',
  'urgent',
] as const;
export const MAJOR_WORKS_STATUSES = [
  'planned',
  'quoting',
  'approved',
  'in_progress',
  'on_hold',
  'completed',
  'cancelled',
] as const;
export const MAJOR_WORKS_FILE_BYTES = 10 * 1024 * 1024;
export const majorWorksProjectInputSchema = z
  .object({
    projectId: z.uuid().nullable(),
    title: z.string().trim().min(1).max(120),
    location: z.string().trim().min(1).max(120),
    category: z.enum(EXPENSE_REPAIR_FORECAST_CATEGORIES),
    priority: z.enum(MAJOR_WORKS_PRIORITIES),
    estimateRupees: nonnegativeRupeesSchema,
    plannedStartOn: optionalDate,
    plannedEndOn: optionalDate,
    actualStartOn: optionalDate,
    actualEndOn: optionalDate,
    progressPercent: z.coerce.number().int().min(0).max(100),
    notes: optionalText(2000),
    forecastItemId: optionalUuid,
    expectedUpdatedAt: timestamp.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.projectId === null) !== (value.expectedUpdatedAt === null)) {
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the project before editing.',
      });
    }
    for (const [start, end] of [
      ['plannedStartOn', 'plannedEndOn'],
      ['actualStartOn', 'actualEndOn'],
    ] as const) {
      if (value[start] && value[end] && value[end]! < value[start]!) {
        context.addIssue({
          code: 'custom',
          path: [end],
          message: 'The end date cannot be before the start date.',
        });
      }
    }
  });

export const majorWorksProjectStatusInputSchema = z
  .object({
    projectId: z.uuid(),
    status: z.enum(MAJOR_WORKS_STATUSES),
    reason: optionalText(500),
    approvalBody: z.enum(['committee', 'general_body', 'other']).nullable(),
    approvalDate: optionalDate,
    meetingResolutionId: optionalUuid,
    expectedUpdatedAt: timestamp,
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      (value.status === 'on_hold' || value.status === 'cancelled') &&
      (!value.reason || value.reason.length < 5)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Give a reason of at least 5 characters.',
      });
    }
    if (
      value.status === 'approved' &&
      (!value.approvalBody || !value.approvalDate)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['approvalBody'],
        message: 'Record who approved the work and the approval date.',
      });
    }
  });

export const majorWorksBudgetInputSchema = z
  .object({
    projectId: z.uuid(),
    source: z.enum(['typed', 'sanctioned_work']),
    typedBudgetRupees: nonnegativeRupeesSchema,
    fundWorkId: optionalUuid,
    expectedUpdatedAt: timestamp,
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.source === 'sanctioned_work') !== (value.fundWorkId !== null)) {
      context.addIssue({
        code: 'custom',
        path: ['fundWorkId'],
        message: 'Choose sanctioned work only for the linked budget source.',
      });
    }
  });

export const majorWorksSpendTagInputSchema = z
  .object({
    projectId: z.uuid(),
    entryId: z.uuid(),
    amountRupees: rupeesSchema,
    clientRequestId: z.uuid(),
  })
  .strict();

export const majorWorksSpendTagRemoveInputSchema = z
  .object({
    tagId: z.uuid(),
    reason: z.string().trim().min(5).max(500),
    clientRequestId: z.uuid(),
  })
  .strict();
