// Manage P65 support tickets, visibility and the global pause as MFA-verified developer work.
import { z } from 'zod';
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { ValidationError } from '../errors';
import { deliverSupportTicketPrivileged } from '../privileged/support';
import {
  supportTicketRowSchema,
  supportVisibilitySchema,
} from '../support/support-schemas';
import { requireDeveloperContext } from './operation-context';

const settingsSchema = z
  .array(
    z.object({
      tickets_paused: z.boolean(),
      updated_at: z.iso.datetime({ offset: true }),
      updated_by: z.uuid().nullable(),
    }),
  )
  .length(1);

export async function listDeveloperSupportTickets(
  filters: { societyId?: string; status?: string } = {},
) {
  const context = await requireDeveloperContext();
  const parsedSociety = z
    .uuid()
    .nullable()
    .safeParse(filters.societyId || null);
  const parsedStatus = z
    .enum(['sending', 'not_sent', 'failed', 'open', 'on_hold', 'closed'])
    .nullable()
    .safeParse(filters.status || null);
  if (!parsedSociety.success || !parsedStatus.success) {
    throw new ValidationError({ filters: 'Check the support filters.' });
  }
  const societyId = parsedSociety.data;
  const status = parsedStatus.data;
  const result = await invokeUntypedRpc<unknown>(
    context.db,
    'developer_support_tickets_list',
    { p_society_id: societyId, p_status: status },
  );
  return z.array(supportTicketRowSchema).parse(result);
}

export async function getDeveloperSupportSettings(societyId?: string) {
  const context = await requireDeveloperContext();
  const result = await invokeUntypedRpc<unknown>(
    context.db,
    'developer_support_settings_get',
    {},
  );
  const settings = settingsSchema.parse(result)[0]!;
  let visibility = null;
  if (societyId) {
    const parsedSociety = z.uuid().safeParse(societyId);
    if (!parsedSociety.success) {
      throw new ValidationError({ societyId: 'Choose a valid society.' });
    }
    visibility = supportVisibilitySchema.parse(
      await invokeUntypedRpc<unknown>(
        context.db,
        'developer_support_visibility_get',
        { p_society_id: parsedSociety.data },
      ),
    );
  }
  return { ...settings, visibility };
}

export async function retryDeveloperSupportTicket(
  ticketId: string,
  requestId: string,
) {
  const context = await requireDeveloperContext(requestId);
  const parsed = z.uuid().safeParse(ticketId);
  if (!parsed.success)
    throw new ValidationError({ ticketId: 'Choose a ticket.' });
  await invokeUntypedRpc(context.db, 'developer_support_ticket_retry', {
    p_ticket_id: parsed.data,
    p_request_id: requestId,
  });
  return deliverSupportTicketPrivileged(parsed.data, requestId, {
    force: true,
  });
}

export async function setDeveloperSupportPaused(
  input: unknown,
  requestId: string,
) {
  const parsed = z.object({ paused: z.boolean() }).strict().safeParse(input);
  if (!parsed.success) {
    throw new ValidationError({ form: 'Choose a support setting.' });
  }
  const context = await requireDeveloperContext(requestId);
  await invokeUntypedRpc(context.db, 'developer_support_paused_set', {
    p_paused: parsed.data.paused,
    p_request_id: requestId,
  });
}

export async function setDeveloperSupportVisibility(
  input: unknown,
  requestId: string,
) {
  const parsed = z
    .object({
      societyId: z.uuid(),
      visibility: supportVisibilitySchema,
    })
    .strict()
    .safeParse(input);
  if (!parsed.success) {
    throw new ValidationError({ form: 'Choose a society and visibility.' });
  }
  const context = await requireDeveloperContext(requestId);
  await invokeUntypedRpc(context.db, 'developer_support_visibility_set', {
    p_society_id: parsed.data.societyId,
    p_visibility: parsed.data.visibility,
    p_request_id: requestId,
  });
}
