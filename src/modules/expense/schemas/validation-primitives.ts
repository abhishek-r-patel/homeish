// Share typed string, date, rate and money primitives across Expense schemas.
import { z } from 'zod';
import {
  nonnegativeRupeesSchema,
  rupeesSchema,
} from '@/modules/billing/schemas/validation';

export const timestamp = z.iso.datetime({ offset: true });
export const text = (max: number) => z.string().trim().min(1).max(max);
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);
export const money = z.number().int().safe();
export const optionalPositiveRupees = rupeesSchema.nullable();
export const optionalRate = z
  .string()
  .trim()
  .nullable()
  .transform((value, context) => {
    if (value === null || value === '') return null;
    if (!/^\d{1,2}(\.\d{1,4})?$|^100(\.0{1,4})?$/.test(value)) {
      context.addIssue({
        code: 'custom',
        message: 'Enter a rate from 0 to 100 with up to four decimal places.',
      });
      return z.NEVER;
    }
    return Number(value);
  });

export const signedRupeesSchema = z
  .string()
  .trim()
  .max(33)
  .transform((value, context) => {
    const negative = value.startsWith('-');
    const parsed = nonnegativeRupeesSchema.safeParse(
      negative ? value.slice(1) : value,
    );
    if (!parsed.success) {
      context.addIssue({
        code: 'custom',
        message: 'Enter rupees with at most two decimal places.',
      });
      return z.NEVER;
    }
    return negative ? -parsed.data : parsed.data;
  });

export const monthSchema = z.iso
  .date()
  .refine((value) => value.endsWith('-01'), 'Choose the first of a month.');
