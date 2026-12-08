// Validate Homeish support forms, stored tickets and provider work before use.
import { z } from 'zod';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });

export const supportCategorySchema = z.enum([
  'bug',
  'how_to',
  'access',
  'suggestion',
  'other',
]);
export const supportStatusSchema = z.enum([
  'sending',
  'not_sent',
  'failed',
  'open',
  'on_hold',
  'closed',
]);
export const supportVisibilitySchema = z.enum(['private', 'summary', 'full']);

export const supportTicketContextInputSchema = z
  .object({
    screen: z.string().trim().min(1).max(500),
    module: z
      .string()
      .trim()
      .max(120)
      .transform((value) => value || null),
    appVersion: z.string().trim().min(1).max(80),
    browser: z.string().trim().min(1).max(500),
    referenceId: z
      .union([z.string(), z.null()])
      .transform((value) => value?.trim() || null)
      .pipe(z.string().max(128).nullable()),
  })
  .strict();

export const createSupportTicketInputSchema = z
  .object({
    category: supportCategorySchema,
    subject: z.string().trim().min(1).max(120),
    description: z.string().trim().min(1).max(4000),
    context: supportTicketContextInputSchema,
    filePaths: z.array(z.string().min(1).max(500)).max(3).default([]),
    forUserId: uuid.nullable().default(null),
    forGuard: z.boolean().default(false),
    clientRequestId: uuid,
  })
  .strict()
  .superRefine((input, context) => {
    if (input.forUserId && input.forGuard) {
      context.addIssue({
        code: 'custom',
        path: ['forGuard'],
        message: 'Choose a person or a guard, not both.',
      });
    }
  });

export const supportTicketRowSchema = z
  .object({
    id: uuid,
    society_id: uuid,
    created_by: uuid,
    for_user_id: uuid.nullable(),
    raised_for_guard: z.boolean(),
    category: supportCategorySchema,
    subject: z.string(),
    description: z.string(),
    context: z.object({
      screen: z.string().optional().default('Unknown screen'),
      module: z.string().nullable().optional().default(null),
      app_version: z.string().optional().default('Unknown'),
      browser: z.string().optional().default('Unknown'),
      reference_id: z.string().nullable().optional().default(null),
      role: z.string().optional().default('member'),
    }),
    status: supportStatusSchema,
    zoho_ticket_id: z.string().nullable(),
    zoho_number: z.string().nullable(),
    zoho_contact_id: z.string().nullable(),
    send_attempts: z.number().int().nonnegative(),
    last_error: z.string().nullable(),
    last_send_attempt_at: timestamp.nullable(),
    send_claim_token: uuid.nullable(),
    send_claimed_at: timestamp.nullable(),
    last_synced_at: timestamp.nullable(),
    closed_at: timestamp.nullable(),
    client_request_id: uuid,
    created_at: timestamp,
    updated_at: timestamp,
  })
  .passthrough();

export const supportWorkspaceSchema = z
  .object({
    email: z.email().max(254),
    full_name: z.string().nullable(),
    support_ticket_visibility: supportVisibilitySchema,
    tickets_paused: z.boolean(),
    can_raise_for: z.boolean(),
  })
  .strict();

export const supportBeneficiarySchema = z
  .object({
    id: uuid,
    full_name: z.string().trim().min(1).max(120),
    role: z.enum(['resident', 'hk_supervisor']),
    unit_label: z.string().nullable(),
  })
  .strict();

export const supportTicketFileSchema = z
  .object({
    id: uuid,
    path: z.string().min(1).max(500),
    content_type: z.enum(['image/jpeg', 'image/png']),
    size_bytes: z.number().int().min(1).max(5_242_880),
    deleted_at: timestamp.nullable(),
  })
  .passthrough();

export const supportSummarySchema = z
  .object({
    ticket_number: z.string().nullable(),
    category: supportCategorySchema,
    status: supportStatusSchema,
    created_at: timestamp,
    updated_at: timestamp,
  })
  .strict();

export type SupportTicketRow = z.infer<typeof supportTicketRowSchema>;
export type CreateSupportTicketInput = z.infer<
  typeof createSupportTicketInputSchema
>;
export type SupportVisibility = z.infer<typeof supportVisibilitySchema>;
