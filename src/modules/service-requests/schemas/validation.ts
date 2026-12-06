// Shared service request contracts for database results and form inputs.
import { z } from 'zod';

const uuid = z.uuid();

export const serviceRequestSettingsSchema = z
  .object({ auto_close_days: z.number().int().min(1).max(30).optional() })
  .strict();

export const DEFAULT_SERVICE_REQUEST_SETTINGS = {
  auto_close_days: 3,
} satisfies Required<z.infer<typeof serviceRequestSettingsSchema>>;

export const serviceRequestStatusSchema = z.enum([
  'open',
  'assigned',
  'in_progress',
  'resolved',
  'closed',
  'rejected',
  'reopened',
]);
export const SERVICE_REQUEST_PRIORITIES = [
  'critical',
  'high',
  'medium',
  'low',
] as const;
export const serviceRequestPrioritySchema = z.enum(SERVICE_REQUEST_PRIORITIES);
export const SERVICE_REQUEST_INTAKE_SOURCES = [
  'walk_in',
  'phone',
  'whatsapp',
  'email',
  'helpdesk_app',
  'daily_rounds',
] as const;
export const serviceRequestIntakeSourceSchema = z.enum(
  SERVICE_REQUEST_INTAKE_SOURCES,
);
export type ServiceRequestStatus = z.infer<typeof serviceRequestStatusSchema>;
export type ServiceRequestPriority = z.infer<
  typeof serviceRequestPrioritySchema
>;
export type ServiceRequestIntakeSource = z.infer<
  typeof serviceRequestIntakeSourceSchema
>;

export const serviceRequestEscalationRunSchema = z.object({
  admin: z.number().int().nonnegative(),
  committee: z.number().int().nonnegative(),
  emails: z.array(
    z.object({
      email: z.string(),
      name: z.string().nullable(),
      level: z.enum(['admin', 'committee']),
      request_id: uuid,
      request_label: z.string(),
    }),
  ),
});
