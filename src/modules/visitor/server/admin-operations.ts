// Manage Visitor blacklist entries and module settings.
import 'server-only';
import { z } from 'zod';
import { ValidationError } from '../../../core/errors';
import { visitorSettingsSchema } from '../../../core/modules/registry-shared';
import type { VisitorBlacklistEntry } from '../schemas/visitor';
import { uuid } from '../schemas/visitor';
import { getContext, rpc } from './service-helpers';

export async function listVisitorBlacklist(): Promise<VisitorBlacklistEntry[]> {
  const { context, societyId } = await getContext('visitor:blacklist:read');
  return rpc<VisitorBlacklistEntry[]>(
    context,
    'visitor_list_blacklist',
    { p_society_id: societyId },
    'Could not load the visitor blacklist.',
  );
}

export async function addVisitorBlacklistEntry(
  input: { phone: string; name?: string; reason?: string },
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'visitor:blacklist:manage',
    true,
  );
  const parsed = z
    .object({
      phone: z
        .string()
        .trim()
        .regex(/^\+?[0-9]{7,20}$/),
      name: z.string().trim().max(120).optional(),
      reason: z.string().trim().max(500).optional(),
    })
    .strict()
    .safeParse(input);
  if (!parsed.success) {
    throw new ValidationError({ form: 'Check the blacklist details.' });
  }
  return rpc<string>(
    context,
    'visitor_blacklist_add',
    {
      p_society_id: societyId,
      p_phone: parsed.data.phone,
      p_name: parsed.data.name ?? null,
      p_reason: parsed.data.reason ?? null,
      p_request_id: requestId,
    },
    'Could not add the blacklist entry.',
  );
}

export async function removeVisitorBlacklistEntry(
  blacklistId: string,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'visitor:blacklist:manage',
    true,
  );
  if (!uuid.safeParse(blacklistId).success) {
    throw new ValidationError({ blacklistId: 'Choose a blacklist entry.' });
  }
  return rpc<void>(
    context,
    'visitor_blacklist_remove',
    {
      p_society_id: societyId,
      p_blacklist_id: blacklistId,
      p_request_id: requestId,
    },
    'Could not remove the blacklist entry.',
  );
}

export async function updateVisitorSettings(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'visitor:settings:manage',
    true,
  );
  const parsed = visitorSettingsSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError({
      form: 'Check the visitor module settings.',
    });
  }
  return rpc<Record<string, unknown>>(
    context,
    'visitor_update_settings',
    {
      p_society_id: societyId,
      p_settings: parsed.data,
      p_request_id: requestId,
    },
    'Could not save visitor settings.',
  );
}
