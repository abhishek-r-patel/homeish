// Validate and authorize developer-console mutations at the server boundary.

import { headers } from 'next/headers';

import { z } from 'zod';

import {
  AppError,
  ERROR_MESSAGES,
  ValidationError,
  createRequestId,
  requestIdFromHeaders,
} from '@/core/errors';

import { type DeveloperActionResult } from '@/core/developer/schemas';
import { societyStatusSchema } from '@/core/developer/status';

import { logUnexpectedError } from '@/core/logging/error-logger';

import { MODULE_KEYS } from '@/core/modules';

import { QUICK_ACTION_KEYS } from '@/core/home/quick-actions';

export async function runDeveloperAction(
  route: string,
  operation: (requestId: string) => Promise<DeveloperActionResult>,
): Promise<DeveloperActionResult> {
  let requestId = createRequestId();
  try {
    const requestHeaders = await headers();
    requestId = requestIdFromHeaders(requestHeaders);
    return await operation(requestId);
  } catch (error) {
    if (error instanceof AppError) {
      return {
        ok: false,
        code: error.code,
        message: error.message,
        ...(error.referenceId ? { referenceId: error.referenceId } : {}),
        ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
        ...(error.retryAfterSeconds
          ? { retryAfterSeconds: error.retryAfterSeconds }
          : {}),
      };
    }

    const referenceId = await logUnexpectedError(error, {
      requestId,
      route,
      source: 'server',
    });
    return {
      ok: false,
      code: 'INTERNAL_ERROR',
      message: ERROR_MESSAGES.INTERNAL_ERROR,
      referenceId,
    };
  }
}

export function parseValue<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const fieldErrors = Object.fromEntries(
    parsed.error.issues.map((issue) => [
      String(issue.path[0] ?? 'form'),
      issue.message,
    ]),
  );
  throw new ValidationError(fieldErrors);
}

export function parseForm<T>(
  schema: z.ZodType<T>,
  formData: FormData,
  excludedFields: readonly string[] = [],
): T {
  const values = Object.fromEntries(
    [...formData.entries()].filter(
      ([name]) =>
        !name.startsWith('$ACTION_') && !excludedFields.includes(name),
    ),
  );
  return parseValue(schema, values);
}

export const societyIdSchema = z.uuid();

export const societyLogoPathSchema = z.string().max(500);

export const societyStatusInputSchema = z
  .object({ societyId: societyIdSchema, status: societyStatusSchema })
  .strict();

export const toggleSchema = z
  .object({
    societyId: societyIdSchema,
    moduleKey: z.enum(MODULE_KEYS),
    enabled: z.enum(['true', 'false']).transform((value) => value === 'true'),
  })
  .strict();

export const settingsSchema = z
  .object({
    societyId: societyIdSchema,
    moduleKey: z.enum(MODULE_KEYS),
    settings: z.string().max(8000),
  })
  .strict();

export const errorStatusSchema = z
  .object({
    errorId: societyIdSchema,
    status: z.enum(['resolved', 'ignored']),
    note: z
      .string()
      .trim()
      .max(500)
      .transform((value) => value || null),
  })
  .strict();

export const userErasureSchema = z
  .object({ userId: z.uuid(), confirmation: z.literal('ERASE') })
  .strict();

export const onboardingInputSchema = z
  .object({
    societyId: societyIdSchema,
    stage: z.enum(['agreed', 'setting_up', 'live', 'paused']),
    agreedModules: z.array(z.enum(MODULE_KEYS)),
    goLiveOn: z
      .string()
      .trim()
      .transform((value) => value || null)
      .pipe(z.iso.date().nullable()),
    contactName: z
      .string()
      .trim()
      .max(120)
      .transform((value) => value || null),
    contactPhone: z
      .string()
      .trim()
      .transform((value) => value || null)
      .pipe(
        z
          .string()
          .regex(/^\+?[0-9]{10,15}$/)
          .nullable(),
      ),
    contactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .transform((value) => value || null)
      .pipe(z.email().nullable()),
    notes: z
      .string()
      .trim()
      .max(1000)
      .transform((value) => value || null),
  })
  .strict();

export const featureStatusSchema = z
  .object({
    requestId: z.uuid(),
    status: z.enum(['new', 'agreed', 'declined']),
  })
  .strict();

export const joinedPercentSchema = z
  .object({
    societyId: societyIdSchema,
    percent: z.coerce.number().int().min(1).max(100),
  })
  .strict();

export const settingAccessSchema = z
  .object({
    societyId: societyIdSchema,
    moduleKey: z.enum(MODULE_KEYS),
    settingKey: z.string().trim().min(1).max(120),
    adminCanEdit: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true'),
  })
  .strict();

export const quickActionDefaultsScopeSchema = z.union([
  societyIdSchema,
  z.literal('all'),
]);

export const quickActionRoleSchema = z.enum([
  'admin',
  'committee',
  'resident',
  'guard',
  'hk_supervisor',
]);

export const quickActionKeysSchema = z
  .array(z.enum(QUICK_ACTION_KEYS))
  .min(1, 'Choose at least one action.')
  .max(12);

export const websiteSettingsSchema = z
  .object({
    contactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .transform((value) => value || null)
      .pipe(z.email().nullable()),
    enquiryHourlyLimit: z.coerce.number().int().min(1).max(100),
  })
  .strict();

export const enquiryIdSchema = z.object({ enquiryId: z.uuid() }).strict();
