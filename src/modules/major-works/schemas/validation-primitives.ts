// Share Major Works optional date, UUID, text, timestamp and money schemas.
import { z } from 'zod';

export const timestamp = z.iso.datetime({ offset: true });
export const optionalDate = z
  .string()
  .trim()
  .transform((value) => value || null)
  .pipe(z.iso.date().nullable());
export const optionalUuid = z.uuid().nullable();
export const optionalText = (maximum: number) =>
  z
    .string()
    .trim()
    .max(maximum)
    .transform((value) => value || null);
export const money = z.number().int().safe().min(0);
