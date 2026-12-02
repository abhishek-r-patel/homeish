// Validate P42.5 budget drafts, approvals, changes and settings.
import { z } from 'zod';
import {
  nonnegativeRupeesSchema,
  rupeesSchema,
} from '@/modules/billing/schemas/validation';
import {
  EXPENSE_BUDGET_INCOME_TYPES,
  EXPENSE_BUDGET_PHASINGS,
  expenseBudgetFinancialYearSchema,
  optionalText,
  percentBpSchema,
  spreadExpenseBudgetAmount,
  text,
  timestamp,
} from './budget-common-validation';

const budgetHeadInputSchema = z
  .object({
    categoryId: z.uuid().nullable(),
    incomeType: z.enum(EXPENSE_BUDGET_INCOME_TYPES).nullable(),
    phasing: z.enum(EXPENSE_BUDGET_PHASINGS),
    annualRupees: nonnegativeRupeesSchema,
    monthRupees: z.array(nonnegativeRupeesSchema).length(12),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.categoryId === null) === (value.incomeType === null)) {
      context.addIssue({
        code: 'custom',
        message: 'Choose one category or one income type.',
      });
    }
    if (
      value.monthRupees.reduce((total, amount) => total + amount, 0) !==
      value.annualRupees
    ) {
      context.addIssue({
        code: 'custom',
        path: ['monthRupees'],
        message: 'The monthly amounts must add up to the yearly amount.',
      });
    }
    const expected = spreadExpenseBudgetAmount(
      value.annualRupees,
      value.phasing,
      value.monthRupees,
    );
    if (
      value.phasing !== 'custom' &&
      expected.some((amount, index) => amount !== value.monthRupees[index])
    ) {
      context.addIssue({
        code: 'custom',
        path: ['monthRupees'],
        message: 'The monthly spread no longer matches the yearly amount.',
      });
    }
  });

export const expenseBudgetDraftInputSchema = z
  .object({
    financialYear: expenseBudgetFinancialYearSchema,
    lines: z.array(budgetHeadInputSchema).max(500),
    copySourceYear: expenseBudgetFinancialYearSchema.nullable(),
    copyPercent: percentBpSchema.nullable(),
    expectedVersion: z.number().int().positive().nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    const headKeys = value.lines.map(
      (line) => line.categoryId ?? `income:${line.incomeType}`,
    );
    if (new Set(headKeys).size !== headKeys.length) {
      context.addIssue({
        code: 'custom',
        path: ['lines'],
        message: 'Each budget head can appear only once.',
      });
    }
    if ((value.copySourceYear === null) !== (value.copyPercent === null)) {
      context.addIssue({
        code: 'custom',
        path: ['copyPercent'],
        message: 'Copy preview details are incomplete.',
      });
    }
    if (
      value.copySourceYear !== null &&
      value.copySourceYear !== value.financialYear - 1
    ) {
      context.addIssue({
        code: 'custom',
        path: ['copySourceYear'],
        message: 'Copy only from the previous financial year.',
      });
    }
  });

const approvalFields = {
  approvedBody: z.enum(['committee', 'general_body']),
  approvedOn: z.iso.date(),
  approvalMeetingId: z.uuid().nullable(),
  approvalDocumentId: z.uuid().nullable(),
  approvalNote: optionalText(500),
};

const approvalRefinement = (
  value: {
    approvalMeetingId: string | null;
    approvalDocumentId: string | null;
  },
  context: z.RefinementCtx,
) => {
  if (value.approvalMeetingId && value.approvalDocumentId) {
    context.addIssue({
      code: 'custom',
      path: ['approvalDocumentId'],
      message: 'Link either a meeting resolution or a document, not both.',
    });
  }
};

export const expenseBudgetApproveInputSchema = z
  .object({
    budgetId: z.uuid(),
    ...approvalFields,
    expectedVersion: z.number().int().positive(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine(approvalRefinement);

export const expenseBudgetDiscardInputSchema = z
  .object({
    budgetId: z.uuid(),
    reason: text(5, 500),
    expectedVersion: z.number().int().positive(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const expenseBudgetChangeInputSchema = z
  .object({
    budgetId: z.uuid(),
    changeKind: z.enum(['increase', 'decrease', 'move']),
    categoryId: z.uuid().nullable(),
    incomeType: z.enum(EXPENSE_BUDGET_INCOME_TYPES).nullable(),
    toCategoryId: z.uuid().nullable(),
    toIncomeType: z.enum(EXPENSE_BUDGET_INCOME_TYPES).nullable(),
    amountRupees: rupeesSchema,
    effectiveMonth: z.coerce.number().int().min(1).max(12),
    reason: text(5, 500),
    ...approvalFields,
    expectedVersion: z.number().int().positive(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.categoryId === null) === (value.incomeType === null)) {
      context.addIssue({
        code: 'custom',
        path: ['categoryId'],
        message: 'Choose one source budget head.',
      });
    }
    if (value.changeKind === 'move') {
      if ((value.toCategoryId === null) === (value.toIncomeType === null)) {
        context.addIssue({
          code: 'custom',
          path: ['toCategoryId'],
          message: 'Choose one destination budget head.',
        });
      }
      if (
        value.categoryId === value.toCategoryId &&
        value.incomeType === value.toIncomeType
      ) {
        context.addIssue({
          code: 'custom',
          path: ['toCategoryId'],
          message: 'Choose a different destination head.',
        });
      }
    } else if (value.toCategoryId !== null || value.toIncomeType !== null) {
      context.addIssue({
        code: 'custom',
        path: ['toCategoryId'],
        message: 'A single change has no destination head.',
      });
    }
    approvalRefinement(value, context);
  });

export const expenseBudgetVoidInputSchema = z
  .object({
    changeId: z.uuid(),
    reason: text(5, 500),
    expectedVersion: z.number().int().positive(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const budgetHeadSchema = z.object({
  category_id: z.uuid().nullable(),
  income_type: z.enum(EXPENSE_BUDGET_INCOME_TYPES).nullable(),
  name: z.string(),
  kind: z.enum(['income', 'spending']),
});

export const budgetLineSchema = z.object({
  id: z.uuid(),
  category_id: z.uuid().nullable(),
  income_type: z.enum(EXPENSE_BUDGET_INCOME_TYPES).nullable(),
  name: z.string(),
  phasing: z.enum(EXPENSE_BUDGET_PHASINGS),
  annual_paise: z.number().int().nonnegative(),
  month_paise: z.array(z.number().int().nonnegative()).length(12),
});

export const budgetChangeSchema = z.object({
  id: z.uuid(),
  category_id: z.uuid().nullable(),
  income_type: z.enum(EXPENSE_BUDGET_INCOME_TYPES).nullable(),
  name: z.string(),
  direction: z.enum(['increase', 'decrease']),
  amount_paise: z.number().int().positive(),
  effective_month: z.number().int().min(1).max(12),
  month_paise: z.array(z.number().int().nonnegative()).length(12),
  reason: z.string(),
  approved_body: z.enum(['committee', 'general_body']),
  approved_on: z.iso.date(),
  approval_meeting_id: z.uuid().nullable(),
  approval_document_id: z.uuid().nullable(),
  approval_note: z.string().nullable(),
  pair_id: z.uuid().nullable(),
  voided_at: timestamp.nullable(),
  void_reason: z.string().nullable(),
  created_at: timestamp,
});

export const expenseBudgetSettingsInputSchema = z
  .object({
    forecastMethod: z.enum(['budget', 'average_3_months', 'none']),
    watchPercent: z.number().int().min(50).max(100),
    residentSummary: z.boolean(),
    expectedUpdatedAt: timestamp,
  })
  .strict();
