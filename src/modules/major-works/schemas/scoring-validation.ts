// Validate P50 quotes, criteria, scoring, choices and scenarios.
import { z } from 'zod';
import {
  nonnegativeRupeesSchema,
  rupeesSchema,
} from '@/modules/billing/schemas/validation';
import { timestamp, optionalText, money } from './validation-primitives';

export const majorWorksQuoteInputSchema = z
  .object({
    projectId: z.uuid(),
    vendorQuoteId: z.uuid().nullable(),
    vendorName: z.string().trim().min(1).max(120),
    amountRupees: rupeesSchema,
    scopeNote: z.string().trim().min(1).max(500),
    filePath: optionalText(500),
    likeForLike: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const majorWorksQuoteRemoveInputSchema = z
  .object({
    quoteId: z.uuid(),
    reason: z.string().trim().min(5).max(500),
    exclude: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const majorWorksCriteriaInputSchema = z
  .object({
    projectId: z.uuid(),
    criteria: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(80),
            weight: z.number().int().min(1).max(100),
          })
          .strict(),
      )
      .min(2)
      .max(8),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.criteria.reduce((sum, criterion) => sum + criterion.weight, 0) !==
      100
    ) {
      context.addIssue({
        code: 'custom',
        path: ['criteria'],
        message: 'Criterion weights must total 100.',
      });
    }
  });
export const majorWorksScoringTransitionInputSchema = z
  .object({
    projectId: z.uuid(),
    action: z.enum(['open', 'close', 'not_scored']),
    reason: optionalText(500),
    expectedUpdatedAt: timestamp,
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.action === 'not_scored' &&
      (!value.reason || value.reason.length < 5)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Give a reason for marking the project as not scored.',
      });
    }
  });
export const majorWorksScoresInputSchema = z
  .object({
    projectId: z.uuid(),
    items: z.array(
      z
        .object({
          quoteId: z.uuid(),
          criterionId: z.uuid(),
          score: z.coerce.number().int().min(0).max(10),
        })
        .strict(),
    ),
  })
  .strict();
export const majorWorksChosenQuoteInputSchema = z
  .object({
    projectId: z.uuid(),
    quoteId: z.uuid(),
    reason: z.string().trim().min(5).max(500),
    resolutionId: z.uuid().nullable(),
    expectedUpdatedAt: timestamp,
  })
  .strict();

export const majorWorksScoringSchema = z
  .object({
    project_id: z.uuid(),
    scoring_state: z.enum(['setup', 'open', 'closed', 'not_scored']),
    not_scored_reason: z.string().nullable(),
    chosen_quote_id: z.uuid().nullable(),
    chosen_quote_reason: z.string().nullable(),
    updated_at: timestamp,
    can_manage: z.boolean(),
    quotes: z.array(
      z
        .object({
          id: z.uuid(),
          source: z.enum(['vendor_quote', 'typed']),
          vendor_quote_id: z.uuid().nullable(),
          vendor_name: z.string(),
          amount_paise: money,
          scope_note: z.string(),
          file_path: z.string().nullable(),
          file_url: z.url().nullable().optional(),
          like_for_like: z.boolean(),
          excluded_at: timestamp.nullable(),
          exclusion_reason: z.string().nullable(),
          removed_at: timestamp.nullable(),
          removal_reason: z.string().nullable(),
          weighted_average: z.number().nullable(),
          scorer_count: z.number().int().nonnegative().nullable(),
        })
        .strict(),
    ),
    criteria: z.array(
      z
        .object({
          id: z.uuid(),
          name: z.string(),
          weight: z.number().int().min(1).max(100),
          position: z.number().int().min(1).max(8),
        })
        .strict(),
    ),
    my_scores: z.array(
      z
        .object({
          quote_id: z.uuid(),
          criterion_id: z.uuid(),
          score: z.number().int().min(0).max(10),
        })
        .strict(),
    ),
    vendor_quotes: z.array(
      z
        .object({
          id: z.uuid(),
          request_id: z.uuid(),
          request_title: z.string(),
          vendor_name: z.string(),
          amount_paise: money,
          scope_note: z.string().nullable(),
        })
        .strict(),
    ),
  })
  .strict();

export const majorWorksScenarioInputSchema = z
  .object({
    scenarioId: z.uuid().nullable(),
    projectId: z.uuid(),
    name: z.string().trim().min(1).max(80),
    amountBasis: z.enum(['typed', 'estimate', 'budget']),
    typedAmountRupees: z
      .string()
      .trim()
      .max(32)
      .transform((value) => value || null),
    deductionType: z.enum(['none', 'typed', 'fund']),
    deductionRupees: z
      .string()
      .trim()
      .max(32)
      .transform((value) => value || null),
    fundId: z.uuid().nullable(),
    split: z.enum(['area', 'equal']),
    expectedUpdatedAt: timestamp.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.scenarioId === null) !== (value.expectedUpdatedAt === null)) {
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the scenario before editing.',
      });
    }
    if (
      (value.amountBasis === 'typed') !==
      (value.typedAmountRupees !== null)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['typedAmountRupees'],
        message: 'Enter an amount only for a typed scenario.',
      });
    }
    if (
      (value.deductionType === 'typed') !== (value.deductionRupees !== null) ||
      (value.deductionType === 'fund') !== (value.fundId !== null)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['deductionRupees'],
        message: 'Choose one valid deduction source.',
      });
    }
  })
  .transform((value, context) => {
    const typedAmount = value.typedAmountRupees
      ? nonnegativeRupeesSchema.safeParse(value.typedAmountRupees)
      : null;
    const typedDeduction = value.deductionRupees
      ? nonnegativeRupeesSchema.safeParse(value.deductionRupees)
      : null;
    if (typedAmount && !typedAmount.success) {
      context.addIssue({
        code: 'custom',
        path: ['typedAmountRupees'],
        message:
          typedAmount.error.issues[0]?.message ?? 'Enter a valid amount.',
      });
      return z.NEVER;
    }
    if (typedDeduction && !typedDeduction.success) {
      context.addIssue({
        code: 'custom',
        path: ['deductionRupees'],
        message:
          typedDeduction.error.issues[0]?.message ?? 'Enter a valid deduction.',
      });
      return z.NEVER;
    }
    return {
      ...value,
      typedAmountPaise: typedAmount?.success ? typedAmount.data : null,
      deductionPaise: typedDeduction?.success ? typedDeduction.data : null,
    };
  });

export const majorWorksScenariosSchema = z
  .object({
    can_manage: z.boolean(),
    expense_enabled: z.boolean(),
    scenarios: z.array(
      z
        .object({
          id: z.uuid(),
          project_id: z.uuid(),
          name: z.string(),
          amount_basis: z.enum(['typed', 'estimate', 'budget']),
          typed_amount_paise: money.nullable(),
          deduction_type: z.enum(['none', 'typed', 'fund']),
          deduction_paise: money.nullable(),
          fund_id: z.uuid().nullable(),
          split: z.enum(['area', 'equal']),
          amount_paise: money,
          complete: z.boolean(),
          rounding_difference_paise: money,
          missing_area_units: z.array(
            z.object({ unit_id: z.uuid(), unit_number: z.string() }).strict(),
          ),
          shares: z.array(
            z
              .object({
                unit_id: z.uuid(),
                unit_number: z.string(),
                area_sqft: z.number().positive().nullable(),
                amount_paise: money,
              })
              .strict(),
          ),
          updated_at: timestamp,
        })
        .strict(),
    ),
    funds: z.array(
      z
        .object({
          id: z.uuid(),
          name: z.string(),
          balance_paise: money,
        })
        .strict(),
    ),
    project: z
      .object({
        id: z.uuid(),
        title: z.string(),
        estimate_paise: money,
        budget_paise: money,
      })
      .nullable(),
  })
  .strict();

export type MajorWorksScoring = z.infer<typeof majorWorksScoringSchema>;
export type MajorWorksScenarios = z.infer<typeof majorWorksScenariosSchema>;
