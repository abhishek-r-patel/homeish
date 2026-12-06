// Share P42.5 budget dates, phasing, money-spread and primitive schemas.
import { z } from 'zod';

export const timestamp = z.iso.datetime({ offset: true });
export const text = (min: number, max: number) =>
  z.string().trim().min(min).max(max);
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

export const EXPENSE_BUDGET_PHASINGS = [
  'equal_monthly',
  'quarterly',
  'half_yearly',
  'first_month',
  'custom',
] as const;
export type ExpenseBudgetPhasing = (typeof EXPENSE_BUDGET_PHASINGS)[number];

export const EXPENSE_BUDGET_INCOME_TYPES = [
  'billing',
  'donation',
  'interest',
  'other',
] as const;
export const EXPENSE_BUDGET_MONTHS = [
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
  'January',
  'February',
  'March',
] as const;

export const percentBpSchema = z
  .string()
  .trim()
  .transform((value, context) => {
    if (value === '') return null;
    if (!/^-?\d{1,3}(\.\d)?$/.test(value)) {
      context.addIssue({
        code: 'custom',
        message: 'Enter a percentage from -50 to +100 with up to one decimal.',
      });
      return z.NEVER;
    }
    const percent = Number(value);
    if (percent < -50 || percent > 100) {
      context.addIssue({
        code: 'custom',
        message: 'Enter a percentage from -50 to +100.',
      });
      return z.NEVER;
    }
    return Math.round(percent * 10) * 10;
  });

export function spreadExpenseBudgetAmount(
  annualPaise: number,
  phasing: ExpenseBudgetPhasing,
  custom: readonly number[] | null = null,
) {
  if (phasing === 'custom') return [...(custom ?? [])];
  const slots =
    phasing === 'equal_monthly'
      ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
      : phasing === 'quarterly'
        ? [0, 3, 6, 9]
        : phasing === 'half_yearly'
          ? [0, 6]
          : [0];
  const amountUnits = annualPaise / 100;
  const baseUnits = Math.trunc(amountUnits / slots.length);
  const remainderUnits = amountUnits % slots.length;
  const months = Array.from({ length: 12 }, () => 0);
  for (const slot of slots) months[slot] = baseUnits * 100;
  months[slots.at(-1)!] += remainderUnits * 100;
  return months;
}

export const expenseBudgetFinancialYearSchema = z.coerce
  .number()
  .int()
  .min(2000)
  .max(2100);
