// Developer-only operations for society, module and operations consoles.
import { z } from 'zod';
import { INDIA_TIME_ZONE } from '../../lib/india-time';
import { MODULE_KEYS } from '../modules';
import { PLAN_KEYS } from '../modules/plans';

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value));

export const societyInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    address: optionalText(120),
    city: optionalText(120),
    contactEmail: optionalText(254).pipe(z.email().nullable()),
    contactPhone: optionalText(16).pipe(
      z
        .string()
        .regex(/^\+?[0-9]{10,15}$/)
        .nullable(),
    ),
    timezone: z.literal(INDIA_TIME_ZONE).default(INDIA_TIME_ZONE),
    currency: z
      .string()
      .trim()
      .regex(/^[A-Z]{3}$/),
    unitLabel: z
      .string()
      .trim()
      .min(1)
      .max(24)
      .regex(/^[\p{L} ]+$/u),
    plan: z
      .union([z.enum(PLAN_KEYS), z.literal('')])
      .transform((value) => (value === '' ? null : value)),
  })
  .strict();

export type SocietyInput = z.infer<typeof societyInputSchema>;

export const firstAdminSchema = z
  .object({ email: z.email().trim().toLowerCase().max(254) })
  .strict();

export const pageSizeSchema = z.preprocess(
  (value) => Number(value),
  z.union([z.literal(10), z.literal(25), z.literal(50), z.literal(100)]),
);

export type DeveloperPageSize = z.output<typeof pageSizeSchema>;

export const pageSchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: pageSizeSchema.default(25),
  })
  .strict();

export const errorFilterSchema = pageSchema
  .extend({
    referenceId: z.string().trim().min(4).max(32).optional(),
    societyId: z.uuid().optional(),
    moduleKey: z.enum(MODULE_KEYS).optional(),
    severity: z.enum(['critical', 'error', 'warning', 'info']).optional(),
    status: z.enum(['open', 'resolved', 'ignored']).optional(),
    source: z.enum(['server', 'client', 'job']).optional(),
    userId: z.uuid().optional(),
    from: z.iso.date().optional(),
    before: z.iso.date().optional(),
    text: z.string().trim().min(2).max(60).optional(),
  })
  .strict()
  .refine(({ from, before }) => !from || !before || from < before, {
    path: ['before'],
    message: 'Choose an end date after the start date.',
  });

export const auditFilterSchema = pageSchema
  .extend({
    societyId: z.uuid().optional(),
    actorId: z.uuid().optional(),
    action: z.string().trim().min(2).max(120).optional(),
    entityType: z.string().trim().min(2).max(80).optional(),
    from: z.iso.date().optional(),
    before: z.iso.date().optional(),
  })
  .strict()
  .refine(({ from, before }) => !from || !before || from < before, {
    path: ['before'],
    message: 'Choose an end date after the start date.',
  });

export type ErrorFilters = z.infer<typeof errorFilterSchema>;

export type AuditFilters = z.infer<typeof auditFilterSchema>;

export type DeveloperActionResult =
  | { ok: true; message?: string; societyId?: string }
  | {
      ok: false;
      code: string;
      message: string;
      referenceId?: string;
      fieldErrors?: Readonly<Record<string, string>>;
      retryAfterSeconds?: number;
    };

export const developerUsageRowSchema = z.object({
  societyId: z.uuid(),
  societyName: z.string().min(1).max(120),
  peopleJoined: z.number().int().nonnegative(),
  visitors30d: z.number().int().nonnegative(),
  requests30d: z.number().int().nonnegative(),
  bills30d: z.number().int().nonnegative(),
  notices30d: z.number().int().nonnegative(),
  modulesOn: z.number().int().nonnegative(),
});

export const onboardingSchema = z.object({
  stage: z.enum(['agreed', 'setting_up', 'live', 'paused']),
  agreed_modules: z.array(z.enum(MODULE_KEYS)),
  go_live_on: z.iso.date().nullable(),
  contact_name: z.string().nullable(),
  contact_phone: z.string().nullable(),
  contact_email: z.string().nullable(),
  notes: z.string().nullable(),
  progress: z.object({
    dismissed: z.boolean(),
    residents_joined_percent: z.number().int(),
    total_units: z.number().int(),
    joined_units: z.number().int(),
    steps: z.array(
      z.object({
        key: z.string(),
        module_key: z.string(),
        title: z.string(),
        href: z.string(),
        complete: z.boolean(),
      }),
    ),
  }),
});

export const developerFeatureRequestSchema = z.object({
  id: z.uuid(),
  society_id: z.uuid(),
  society_name: z.string(),
  module_key: z.enum(MODULE_KEYS),
  note: z.string().nullable(),
  status: z.enum(['new', 'agreed', 'declined']),
  requested_by: z.string(),
  created_at: z.iso.datetime({ offset: true }),
});
