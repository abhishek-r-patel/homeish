// Validate the shared gate-contact input and database response shape.
import { z } from 'zod';

export const gateContactPhoneSchema = z
  .string()
  .trim()
  .max(20)
  .refine(
    (value) =>
      /^\+?[0-9][0-9 -]*[0-9]$/.test(value) &&
      value.replace(/\D/g, '').length >= 3 &&
      value.replace(/\D/g, '').length <= 15,
    'Enter a phone number with 3 to 15 digits.',
  );
export const gateContactSchema = z
  .object({
    label: z.string().trim().min(1).max(40),
    phone: gateContactPhoneSchema,
    sort_order: z.number().int().min(0).max(2),
  })
  .strict();
export const gateContactsSchema = z.array(gateContactSchema).max(3);

export type GateContact = z.infer<typeof gateContactSchema>;
