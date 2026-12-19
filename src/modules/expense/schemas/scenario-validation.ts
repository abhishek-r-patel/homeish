// Validate P77 maintenance comparisons and allocate integer increments exactly.
import { z } from 'zod';
import {
  nonnegativeRupeesSchema,
  rupeesSchema,
} from '@/modules/billing/schemas/validation';
import {
  EXPENSE_BUDGET_INCOME_TYPES,
  text,
} from '@/modules/expense/schemas/budget-common-validation';

const paiseSchema = z
  .union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)])
  .transform(BigInt);

export const maintenanceScenarioHeadSchema = z
  .object({
    categoryId: z.uuid().nullable(),
    incomeType: z.enum(EXPENSE_BUDGET_INCOME_TYPES).nullable(),
    recovery: z.enum(['full', 'partial', 'excluded']),
    amountRupees: z.string().trim(),
  })
  .strict()
  .transform((head, context) => {
    if (head.recovery !== 'partial' && head.amountRupees !== '')
      context.addIssue({
        code: 'custom',
        message: 'Only a partial head has a recoverable amount.',
      });
    const amount =
      head.recovery === 'partial'
        ? rupeesSchema.safeParse(head.amountRupees)
        : { success: true as const, data: 0 };
    if (!amount.success) {
      context.addIssue({
        code: 'custom',
        message: 'Enter a positive recoverable amount.',
      });
      return { ...head, recoverablePaise: null };
    }
    if ((head.categoryId === null) === (head.incomeType === null)) {
      context.addIssue({
        code: 'custom',
        message: 'Choose exactly one budget head.',
      });
    }
    return { ...head, recoverablePaise: amount.data };
  });

const fundingInputSchema = z
  .object({
    amountRupees: z.string().trim().default('0.00'),
    reference: z.string().trim().max(200),
  })
  .strict()
  .transform((value, context) => {
    const amount = nonnegativeRupeesSchema.safeParse(value.amountRupees);
    if (!amount.success) {
      context.addIssue({
        code: 'custom',
        message: 'Enter a valid funding amount.',
      });
      return { amountPaise: 0, reference: value.reference };
    }
    if (amount.data > 0 && value.reference.length < 2) {
      context.addIssue({
        code: 'custom',
        message: 'Enter the approval reference for this funding.',
      });
    }
    return { amountPaise: amount.data, reference: value.reference };
  });

export const maintenanceScenarioChargeSchema = z
  .object({
    chargeTypeId: z.uuid(),
    targetRupees: z.string().trim(),
    method: z.enum(['equal', 'area', 'mixed', 'custom', 'percent_of_charge']),
    fixedRupees: z.string().trim().default('0.00'),
    areaRupees: z.string().trim().default('0.00'),
    baseChargeTypeId: z.uuid().nullable().default(null),
    percentBasisPoints: z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .nullable()
      .default(null),
    customAmounts: z
      .array(
        z.object({
          unitId: z.uuid(),
          amountRupees: rupeesSchema,
        }),
      )
      .max(1000)
      .default([]),
    exemptUnitIds: z.array(z.uuid()).max(1000).default([]),
    gapFunding: fundingInputSchema,
  })
  .strict()
  .transform((charge, context) => {
    const target = rupeesSchema.safeParse(charge.targetRupees);
    const fixed = nonnegativeRupeesSchema.safeParse(charge.fixedRupees);
    const area = nonnegativeRupeesSchema.safeParse(charge.areaRupees);
    if (!target.success || !fixed.success || !area.success) {
      context.addIssue({
        code: 'custom',
        message: 'Enter valid charge and rate amounts.',
      });
      return null;
    }
    if (charge.method === 'mixed' && (fixed.data === 0 || area.data === 0)) {
      context.addIssue({
        code: 'custom',
        message: 'Mixed rates need both a fixed amount and an area rate.',
      });
    }
    if (
      charge.method === 'percent_of_charge' &&
      (charge.baseChargeTypeId === null || charge.percentBasisPoints === null)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Percentage rates need a base charge and percentage.',
      });
    }
    if (
      charge.method !== 'percent_of_charge' &&
      (charge.baseChargeTypeId !== null || charge.percentBasisPoints !== null)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Only percentage rates use a base charge.',
      });
    }
    if (charge.method === 'custom' && charge.customAmounts.length === 0) {
      context.addIssue({
        code: 'custom',
        message: 'Enter a custom amount for every eligible flat.',
      });
    }
    if (new Set(charge.exemptUnitIds).size !== charge.exemptUnitIds.length) {
      context.addIssue({
        code: 'custom',
        message: 'Remove duplicate exemption units.',
      });
    }
    return {
      ...charge,
      targetPaise: target.data,
      fixedPaise: fixed.data,
      areaRatePaise: area.data,
    };
  })
  .refine((charge) => charge !== null);

export const maintenanceScenarioInputSchema = z
  .object({
    scenarioId: z.uuid().nullable(),
    financialYear: z.coerce.number().int().min(2000).max(2100),
    name: text(2, 120),
    budgetId: z.uuid(),
    expectedBudgetVersion: z.number().int().positive(),
    expectedRevision: z.number().int().positive().nullable(),
    months: z.array(z.iso.date()).min(1).max(12),
    heads: z.array(maintenanceScenarioHeadSchema).min(1).max(500),
    reserve: fundingInputSchema,
    offsets: z.array(fundingInputSchema).max(100),
    priorSurplus: fundingInputSchema,
    alreadyProvidedPaise: paiseSchema,
    alreadyProvidedReference: z.string().trim().max(200),
    charges: z.array(maintenanceScenarioChargeSchema).min(1).max(100),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((input, context) => {
    const headKeys = input.heads.map(
      (head) => head.categoryId ?? `income:${head.incomeType}`,
    );
    if (new Set(headKeys).size !== headKeys.length) {
      context.addIssue({
        code: 'custom',
        path: ['heads'],
        message: 'Each budget head can appear only once.',
      });
    }
    if (
      input.months.some(
        (month) =>
          !month.endsWith('-01') ||
          month < `${input.financialYear}-04-01` ||
          month > `${input.financialYear + 1}-03-01`,
      )
    ) {
      context.addIssue({
        code: 'custom',
        path: ['months'],
        message: 'Choose first-day months inside this financial year.',
      });
    }
    if (new Set(input.months).size !== input.months.length) {
      context.addIssue({
        code: 'custom',
        path: ['months'],
        message: 'Remove duplicate months.',
      });
    }
    if (
      new Set(input.charges.map((charge) => charge?.chargeTypeId)).size !==
      input.charges.length
    ) {
      context.addIssue({
        code: 'custom',
        path: ['charges'],
        message: 'Each charge can appear only once.',
      });
    }
  });

const outputRowSchema = z.object({
  unit_id: z.uuid(),
  unit_number: z.string(),
  occupancy: z.enum(['owner', 'tenant', 'vacant']),
  provisional: z.boolean(),
  eligible: z.boolean(),
  exempt: z.boolean(),
  area_sqft: z.string().nullable(),
  weight: z.string(),
  exact_numerator: z.string(),
  exact_denominator: z.string(),
  fractional_rank: z.number().int().nullable(),
  amount_paise: z.string().regex(/^\d+$/),
  balancing_adjustment_paise: z.number().int(),
  exemption_funding_paise: z.string().regex(/^\d+$/),
  month_start: z.iso.date(),
  charge_type_id: z.uuid(),
  charge_name: z.string(),
});

export const maintenanceScenarioCompareSchema = z.object({
  financial_year: z.number().int(),
  budget_id: z.uuid(),
  budget_version: z.number().int(),
  rounding: z.enum(['paise', 'rupee']),
  scenarios: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      revision: z.number().int(),
      version_id: z.uuid(),
      target_paise: z.string(),
      allocated_paise: z.string(),
      exemption_funding_paise: z.string(),
      rounding_difference_paise: z.string(),
      annual_difference_paise: z.string(),
      approved_on: z.iso.date().nullable().optional().default(null),
      approval_reference: z.string().nullable().optional().default(null),
      months: z.array(z.iso.date()),
      charges: z.array(
        z.object({
          charge_type_id: z.uuid(),
          charge_name: z.string(),
          method: z.string(),
          target_paise: z.string(),
          allocated_paise: z.string(),
          gap_funding_paise: z.string(),
        }),
      ),
      rows: z.array(outputRowSchema),
      budget_stale: z.boolean(),
    }),
  ),
  charges: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      method: z.string(),
      amount_paise: z.number().int().nullable(),
      eligibility: z.string(),
    }),
  ),
  units: z.array(
    z.object({
      id: z.uuid(),
      number: z.string(),
      area_sqft: z.string().nullable(),
    }),
  ),
});

export function allocateLargestRemainder(
  totalPaise: bigint,
  weights: readonly bigint[],
  increment: bigint,
): {
  amounts: bigint[];
  remainder: bigint;
  ranks: (number | null)[];
} {
  const zero = BigInt(0);
  const one = BigInt(1);
  if (
    (increment !== one && increment !== BigInt(100)) ||
    totalPaise < zero ||
    totalPaise % increment !== zero
  ) {
    throw new RangeError('The total must be an exact permitted increment.');
  }
  const weightTotal = weights.reduce((sum, weight) => sum + weight, zero);
  if (weights.length === 0 || weightTotal <= zero) {
    throw new RangeError('At least one positive allocation weight is needed.');
  }
  if (weights.some((weight) => weight < zero)) {
    throw new RangeError('Allocation weights cannot be negative.');
  }
  const units = totalPaise / increment;
  const ranked = weights.map((weight, index) => ({
    index,
    floor: (units * weight) / weightTotal,
    remainder: (units * weight) % weightTotal,
  }));
  const distributed = ranked.reduce((sum, row) => sum + row.floor, zero);
  const toDistribute = units - distributed;
  const order = [...ranked].sort((left, right) =>
    left.remainder === right.remainder
      ? left.index - right.index
      : left.remainder > right.remainder
        ? -1
        : 1,
  );
  for (const row of order.slice(0, Number(toDistribute))) row.floor += one;
  const ranks = Array.from(
    { length: weights.length },
    () => null as number | null,
  );
  order.forEach((row, index) => {
    ranks[row.index] = index + 1;
  });
  const amounts = ranked.map((row) => row.floor * increment);
  const remainder = amounts.reduce((sum, amount) => sum - amount, totalPaise);
  return { amounts, remainder, ranks };
}

export type MaintenanceScenarioInput = z.input<
  typeof maintenanceScenarioInputSchema
>;
export type MaintenanceScenario = z.infer<
  typeof maintenanceScenarioCompareSchema
>;

export const maintenanceScenarioApprovalInputSchema = z
  .object({
    versionId: z.uuid(),
    approvedOn: z.iso.date(),
    reference: text(2, 200),
    clientRequestId: z.uuid(),
  })
  .strict();
