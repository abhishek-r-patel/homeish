// Share optional-field and version validators across toolkit contracts.
import { z } from 'zod';

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

export const optionalDate = z
  .union([z.literal(''), z.iso.date('Enter a valid date.'), z.null()])
  .transform((value) => value || null);

export const optionalUuid = z
  .union([z.literal(''), z.uuid(), z.null()])
  .transform((value) => value || null);

export const version = z.number().int().min(1);
