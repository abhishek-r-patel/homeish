// Validate P42.5 budget workspaces, copy previews and resident reports.
import { z } from 'zod';
import { timestamp } from './validation-primitives';
import {
  EXPENSE_BUDGET_INCOME_TYPES,
  expenseBudgetFinancialYearSchema,
  percentBpSchema,
} from './budget-common-validation';
import {
  budgetChangeSchema,
  budgetHeadSchema,
  budgetLineSchema,
} from './budget-input-validation';

export const expenseBudgetSchema = z.object({
  financial_year: expenseBudgetFinancialYearSchema,
  today: z.iso.date(),
  can_manage: z.boolean(),
  settings: z.object({
    budget_forecast_method: z.enum(['budget', 'average_3_months', 'none']),
    budget_watch_percent: z.number().int().min(50).max(100),
    budget_resident_summary: z.boolean(),
    updated_at: timestamp,
  }),
  budget: z
    .object({
      id: z.uuid(),
      financial_year: expenseBudgetFinancialYearSchema,
      status: z.enum(['draft', 'approved']),
      copy_source_year: expenseBudgetFinancialYearSchema.nullable(),
      copy_percent_bp: z.number().int().min(-5000).max(10000).nullable(),
      approved_body: z.enum(['committee', 'general_body']).nullable(),
      approved_on: z.iso.date().nullable(),
      approval_meeting_id: z.uuid().nullable(),
      approval_document_id: z.uuid().nullable(),
      approval_note: z.string().nullable(),
      approved_by: z.uuid().nullable(),
      approved_at: timestamp.nullable(),
      version: z.number().int().positive(),
      created_at: timestamp,
      updated_at: timestamp,
    })
    .nullable(),
  heads: z.array(budgetHeadSchema),
  lines: z.array(budgetLineSchema),
  changes: z.array(budgetChangeSchema),
  current_plan: z.array(
    budgetHeadSchema.extend({
      line_id: z.uuid().nullable(),
      original_paise: z.number().int().nonnegative(),
      changes_paise: z.number().int(),
      current_paise: z.number().int().nonnegative(),
      original_month_paise: z.array(z.number().int().nonnegative()).length(12),
      current_month_paise: z.array(z.number().int().nonnegative()).length(12),
    }),
  ),
  approval_choices: z.object({
    meetings: z.array(z.object({ id: z.uuid(), label: z.string() })),
    documents: z.array(z.object({ id: z.uuid(), label: z.string() })),
  }),
});

export const expenseBudgetCopyPreviewInputSchema = z
  .object({
    financialYear: expenseBudgetFinancialYearSchema,
    percent: percentBpSchema.nullable(),
  })
  .strict();

export const expenseBudgetCopyPreviewSchema = z.object({
  source_financial_year: expenseBudgetFinancialYearSchema,
  percent_bp: z.number().int().min(-5000).max(10000),
  lines: z.array(
    z.object({
      category_id: z.uuid().nullable(),
      income_type: z.enum(EXPENSE_BUDGET_INCOME_TYPES).nullable(),
      name: z.string(),
      annual_paise: z.number().int().nonnegative(),
      phasing: z.literal('equal_monthly'),
      month_paise: z.array(z.number().int().nonnegative()).length(12),
    }),
  ),
});

export const expenseBudgetReportInputSchema = z
  .object({
    financialYear: expenseBudgetFinancialYearSchema,
    asOf: z.iso.date(),
  })
  .strict();

const expenseBudgetReportSummarySchema = z.object({
  category_id: z.uuid().nullable(),
  income_type: z.enum(EXPENSE_BUDGET_INCOME_TYPES).nullable(),
  name: z.string(),
  kind: z.enum(['income', 'spending']),
  budgeted: z.boolean(),
  original_paise: z.number().int().nonnegative(),
  changes_paise: z.number().int(),
  current_paise: z.number().int().nonnegative(),
  plan_to_date_paise: z.number().int().nonnegative(),
  actual_to_date_paise: z.number().int(),
  difference_paise: z.number().int(),
  difference_label: z.enum([
    'Better than budget',
    'Below budget',
    'Over budget',
  ]),
  percent_used_bp: z.number().nullable(),
  burn_rate_bp: z.number().nullable(),
  warning: z.enum(['on_track', 'watch', 'over_plan']).nullable(),
  projected_year_end_paise: z.number().nullable(),
  projected_overrun_paise: z.number().positive().nullable(),
  projection_available: z.boolean(),
});

export const expenseBudgetReportSchema = z.object({
  financial_year: expenseBudgetFinancialYearSchema,
  from: z.iso.date(),
  to: z.iso.date(),
  as_of: z.iso.date(),
  approved: z.boolean(),
  forecast_method: z.enum(['budget', 'average_3_months', 'none']),
  months_averaged: z.number().int().nonnegative(),
  summary: z.array(expenseBudgetReportSummarySchema),
  months: z.array(
    z.object({
      month: z.iso.date(),
      heads: z.array(
        z.object({
          category_id: z.uuid().nullable(),
          income_type: z.enum(EXPENSE_BUDGET_INCOME_TYPES).nullable(),
          name: z.string(),
          kind: z.enum(['income', 'spending']),
          budget_paise: z.number().int().nonnegative(),
          actual_paise: z.number().int(),
        }),
      ),
    }),
  ),
  cash_flow: z.array(
    z.object({
      month: z.iso.date(),
      money_in_paise: z.number().int().nonnegative(),
      money_out_paise: z.number().int().nonnegative(),
      net_paise: z.number().int(),
      running_paise: z.number().int(),
      is_estimate: z.boolean(),
      forecast_available: z.boolean(),
    }),
  ),
  opening_money_paise: z.number().int(),
  accounts_added_opening_paise: z.number().int(),
});

export const expenseBudgetResidentSummarySchema = z.object({
  shared: z.boolean(),
  financial_year: expenseBudgetFinancialYearSchema,
  approved_on: z.iso.date().nullable(),
  rows: z.array(
    z.object({
      category_id: z.uuid().nullable(),
      income_type: z.enum(EXPENSE_BUDGET_INCOME_TYPES).nullable(),
      name: z.string(),
      kind: z.enum(['income', 'spending']),
      current_paise: z.number().int().nonnegative(),
      actual_to_date_paise: z.number().int(),
      percent_used_bp: z.number().int().nullable(),
    }),
  ),
  totals: z.object({
    income_paise: z.number().int().nonnegative(),
    spending_paise: z.number().int().nonnegative(),
  }),
});

export type ExpenseBudget = z.infer<typeof expenseBudgetSchema>;
export type ExpenseBudgetCopyPreview = z.infer<
  typeof expenseBudgetCopyPreviewSchema
>;
export type ExpenseBudgetReport = z.infer<typeof expenseBudgetReportSchema>;
export type ExpenseBudgetResidentSummary = z.infer<
  typeof expenseBudgetResidentSummarySchema
>;
