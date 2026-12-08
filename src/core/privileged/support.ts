// Deliver, refresh, retain and erase Homeish support tickets through the narrow Zoho adapter.
import 'server-only';
import { z } from 'zod';
import { serverEnvironment } from '../config/server-env';
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { sendTransactionalEmail } from './transactional-email';
import {
  createZohoDeskAdapter,
  type ZohoDeskAdapter,
  type ZohoDeskUsage,
} from '../support/zoho-desk';
import { supportTicketRowSchema } from '../support/support-schemas';
import { privilegedClient } from './server-client';

const configuredAdapter = createZohoDeskAdapter({
  accountsUrl: serverEnvironment.server.ZOHO_ACCOUNTS_URL,
  apiBaseUrl: serverEnvironment.server.ZOHO_DESK_API_BASE,
  clientId: serverEnvironment.server.ZOHO_DESK_CLIENT_ID,
  clientSecret: serverEnvironment.server.ZOHO_DESK_CLIENT_SECRET,
  departmentId: serverEnvironment.server.ZOHO_DESK_DEPARTMENT_ID,
  orgId: serverEnvironment.server.ZOHO_DESK_ORG_ID,
  refreshToken: serverEnvironment.server.ZOHO_DESK_REFRESH_TOKEN,
  subjectPrefix: serverEnvironment.server.ZOHO_DESK_SUBJECT_PREFIX,
  logger: (event, context) => {
    console.warn('Homeish Zoho Desk request failed.', {
      event,
      operation: context.operation,
      reason: context.reason,
      status: context.status,
    });
  },
});

const deliverySchema = z
  .object({
    ticket: supportTicketRowSchema,
    societyName: z.string().min(1).max(160),
    contactEmail: z.email().max(254),
    contactName: z.string().min(1).max(120),
    files: z
      .array(
        z.object({
          id: z.uuid(),
          path: z.string().min(1).max(500),
          contentType: z.enum(['image/jpeg', 'image/png']),
          sizeBytes: z.number().int().min(1).max(5_242_880),
        }),
      )
      .max(3),
  })
  .strict();

const cursorSchema = z
  .array(
    z.object({
      last_modified_at: z.iso.datetime({ offset: true }),
      query_from: z.iso.datetime({ offset: true }),
      from_offset: z.number().int().nonnegative(),
      query_through_at: z.iso.datetime({ offset: true }).nullable(),
      overlap_seconds: z.number().int().min(0),
      page_limit: z.number().int().min(1).max(20),
      updated_at: z.iso.datetime({ offset: true }),
    }),
  )
  .length(1);

function dailyAllowance() {
  return serverEnvironment.server.ZOHO_DESK_DAILY_CREDITS ?? 5_000;
}

async function sendDeveloperAlert(subject: string, textContent: string) {
  const email = serverEnvironment.server.DEVELOPER_ALERT_EMAIL;
  if (!email) {
    console.warn('Homeish developer support alert was not delivered.', {
      reason: 'developer_email_not_configured',
    });
    return;
  }
  const result = await sendTransactionalEmail({
    to: { email, name: 'Homeish developer' },
    subject,
    textContent,
  });
  if (!result.sent) {
    console.warn('Homeish developer support alert was not delivered.', {
      reason: result.reason,
    });
  }
}

async function recordUsage(usage: ZohoDeskUsage) {
  if (usage.creditWeight <= 0) return true;
  try {
    const result = await invokeUntypedRpc<unknown>(
      privilegedClient,
      'support_zoho_credit_record',
      { p_credits: usage.creditWeight, p_daily_limit: dailyAllowance() },
    );
    const parsed = z
      .array(
        z.object({
          may_refresh: z.boolean(),
          threshold_crossed: z.boolean(),
        }),
      )
      .length(1)
      .parse(result)[0]!;
    if (parsed.threshold_crossed) {
      await sendDeveloperAlert(
        'Homeish support sync paused at 80% Zoho credits',
        'Homeish paused automatic Zoho status refreshes for today after reaching 80% of the configured daily credit allowance. Ticket creation still works.',
      );
    }
    return parsed.may_refresh;
  } catch {
    console.error('Homeish could not record Zoho Desk credit usage.', {
      requestCount: usage.requestCount,
    });
    return false;
  }
}

async function mayRefresh() {
  try {
    const result = await invokeUntypedRpc<unknown>(
      privilegedClient,
      'support_zoho_credit_status',
      { p_daily_limit: dailyAllowance() },
    );
    return z
      .array(z.object({ may_refresh: z.boolean() }))
      .length(1)
      .parse(result)[0]!.may_refresh;
  } catch {
    console.error('Homeish could not check Zoho Desk credit usage.');
    return false;
  }
}

function isImageBytes(contentType: string, bytes: Uint8Array) {
  if (contentType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  return (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

async function loadScreenshots(files: z.infer<typeof deliverySchema>['files']) {
  const screenshots = [];
  for (const file of files) {
    const { data, error } = await privilegedClient.storage
      .from('support-files')
      .download(file.path);
    if (error || !data) {
      throw new Error('A support screenshot could not be loaded.', {
        cause: error,
      });
    }
    const bytes = new Uint8Array(await data.arrayBuffer());
    if (
      bytes.byteLength !== file.sizeBytes ||
      !isImageBytes(file.contentType, bytes)
    ) {
      throw new Error('A support screenshot is not the declared image type.');
    }
    screenshots.push({
      contentType: file.contentType,
      data: bytes,
      name: file.path.split('/').at(-1)!,
    });
  }
  return screenshots;
}

async function latestTicket(ticketId: string) {
  const result = await invokeUntypedRpc<unknown>(
    privilegedClient,
    'support_ticket_provider_get',
    { p_ticket_id: ticketId },
  );
  return supportTicketRowSchema.parse(result);
}

async function claimTicket(
  ticketId: string,
  claimToken: string,
  force = false,
) {
  const result = await invokeUntypedRpc<unknown>(
    privilegedClient,
    'support_ticket_send_claim',
    { p_ticket_id: ticketId, p_claim_token: claimToken, p_force: force },
  );
  return supportTicketRowSchema.parse(result);
}

async function deliveryPayload(ticketId: string, claimToken: string) {
  const result = await invokeUntypedRpc<unknown>(
    privilegedClient,
    'support_ticket_delivery_get',
    { p_ticket_id: ticketId, p_claim_token: claimToken },
  );
  return deliverySchema.parse(result);
}

async function completeSend(
  ticketId: string,
  claimToken: string,
  value: {
    ticket: {
      contactId: string | null;
      id: string;
      number: string;
    };
  },
) {
  const result = await invokeUntypedRpc<unknown>(
    privilegedClient,
    'support_ticket_send_complete',
    {
      p_ticket_id: ticketId,
      p_claim_token: claimToken,
      p_zoho_ticket_id: value.ticket.id,
      p_zoho_number: value.ticket.number,
      p_zoho_contact_id: value.ticket.contactId,
    },
  );
  return supportTicketRowSchema.parse(result);
}

async function failSend(ticketId: string, claimToken: string, code: string) {
  const result = await invokeUntypedRpc<unknown>(
    privilegedClient,
    'support_ticket_send_fail',
    {
      p_ticket_id: ticketId,
      p_claim_token: claimToken,
      p_error_code: `ZOHO_${code.toUpperCase()}`,
    },
  );
  return supportTicketRowSchema.parse(result);
}

export async function deliverSupportTicketPrivileged(
  ticketId: string,
  requestId: string,
  options: {
    adapter?: ZohoDeskAdapter;
    force?: boolean;
  } = {},
) {
  const claimToken = crypto.randomUUID();
  let claimed;
  try {
    claimed = await claimTicket(ticketId, claimToken, options.force ?? false);
  } catch (error) {
    const code =
      error instanceof Error &&
      typeof error.cause === 'object' &&
      error.cause !== null &&
      'code' in error.cause
        ? String(error.cause.code)
        : '';
    if (code === '55P03') return latestTicket(ticketId);
    throw error;
  }
  const adapter = options.adapter ?? configuredAdapter;
  try {
    const delivery = await deliveryPayload(claimed.id, claimToken);
    const screenshots = await loadScreenshots(delivery.files);
    const context = [
      '',
      `Society: ${delivery.societyName}`,
      `Role: ${delivery.ticket.context.role}`,
      `Screen: ${delivery.ticket.context.screen}`,
      `Module: ${delivery.ticket.context.module ?? 'Core'}`,
      `App version: ${delivery.ticket.context.app_version}`,
      `Browser: ${delivery.ticket.context.browser}`,
      `Reference ID: ${delivery.ticket.context.reference_id ?? 'Not supplied'}`,
    ].join('\n');
    const result = await adapter.createTicket({
      category: delivery.ticket.category,
      contactEmail: delivery.contactEmail,
      contactName: delivery.contactName,
      description: `${delivery.ticket.description}\n${context}`,
      homeishTicketId: delivery.ticket.id,
      requestId,
      screenshots,
      subject: delivery.ticket.subject,
    });
    await recordUsage(result.usage);
    if (!result.ok) {
      return failSend(claimed.id, claimToken, result.code);
    }
    return completeSend(claimed.id, claimToken, result.value);
  } catch (error) {
    const causeCode =
      error instanceof Error && error.message.includes('screenshot')
        ? 'SCREENSHOT_INVALID'
        : 'DELIVERY_FAILED';
    return failSend(claimed.id, claimToken, causeCode);
  }
}

export async function refreshSupportTicketPrivileged(
  ticketId: string,
  requestId: string,
  adapter: ZohoDeskAdapter = configuredAdapter,
) {
  const ticket = await latestTicket(ticketId);
  if (
    !ticket.zoho_ticket_id ||
    !['open', 'on_hold'].includes(ticket.status) ||
    (ticket.last_synced_at &&
      Date.now() - Date.parse(ticket.last_synced_at) < 10 * 60_000) ||
    !(await mayRefresh())
  ) {
    return ticket;
  }
  const result = await adapter.getTicket({
    requestId,
    ticketId: ticket.zoho_ticket_id,
  });
  await recordUsage(result.usage);
  if (!result.ok) return ticket;
  const updated = await invokeUntypedRpc<unknown>(
    privilegedClient,
    'support_ticket_sync_status',
    {
      p_ticket_id: ticket.id,
      p_status: result.value.status,
      p_modified_at: result.value.modifiedTime ?? new Date().toISOString(),
    },
  );
  return supportTicketRowSchema.parse(updated);
}

async function refreshChangedTickets(requestId: string) {
  if (!(await mayRefresh())) return 0;
  const cursor = cursorSchema.parse(
    await invokeUntypedRpc<unknown>(
      privilegedClient,
      'support_sync_cursor_get',
      {},
    ),
  )[0]!;
  const through = cursor.query_through_at ?? new Date().toISOString();
  const result = await configuredAdapter.listTicketsChangedSince({
    from: cursor.from_offset,
    maxPages: cursor.page_limit,
    modifiedSince: cursor.query_from,
    modifiedThrough: through,
    pageSize: 50,
    requestId,
  });
  await recordUsage(result.usage);
  if (!result.ok) return 0;
  for (const ticket of result.value.tickets) {
    if (!ticket.homeishTicketId) continue;
    await invokeUntypedRpc(privilegedClient, 'support_ticket_sync_status', {
      p_ticket_id: ticket.homeishTicketId,
      p_status: ticket.status,
      p_modified_at: ticket.modifiedTime ?? through,
    }).catch((error) => {
      console.error('Homeish could not apply a Zoho ticket update.', {
        reason:
          error instanceof Error ? error.message : 'database_operation_failed',
      });
    });
  }
  await invokeUntypedRpc(privilegedClient, 'support_sync_cursor_advance', {
    p_modified_at: through,
    p_next_from: result.value.nextFrom ?? 0,
    p_complete: result.value.nextFrom === null,
  });
  return result.value.tickets.length;
}

async function retryErasureClaims(requestId: string) {
  for (let index = 0; index < 10; index += 1) {
    const claimToken = crypto.randomUUID();
    const rows = z
      .array(
        z.object({
          id: z.uuid(),
          provider_contact_id: z.string(),
          action: z.literal('delete_contact'),
        }),
      )
      .parse(
        await invokeUntypedRpc(privilegedClient, 'support_erasure_claim', {
          p_claim_token: claimToken,
        }),
      );
    const claim = rows[0];
    if (!claim) return;
    const result = await configuredAdapter.deleteContact({
      contactId: claim.provider_contact_id,
      requestId,
    });
    await recordUsage(result.usage);
    if (result.ok) {
      await invokeUntypedRpc(privilegedClient, 'support_erasure_complete', {
        p_retry_id: claim.id,
        p_claim_token: claimToken,
      });
    } else {
      await invokeUntypedRpc(privilegedClient, 'support_erasure_fail', {
        p_retry_id: claim.id,
        p_claim_token: claimToken,
        p_error_code: `ZOHO_${result.code.toUpperCase()}`,
      });
    }
  }
}

export async function runSupportDailyTaskPrivileged(
  periodKey: string,
  requestId = crypto.randomUUID(),
) {
  const due = z.array(supportTicketRowSchema).parse(
    await invokeUntypedRpc(privilegedClient, 'support_tickets_send_due', {
      p_limit: 50,
    }),
  );
  for (const ticket of due) {
    await deliverSupportTicketPrivileged(ticket.id, requestId);
  }
  const expired = z
    .number()
    .int()
    .nonnegative()
    .parse(
      await invokeUntypedRpc(
        privilegedClient,
        'support_tickets_expire_failed',
        {},
      ),
    );
  await refreshChangedTickets(requestId);
  await retryErasureClaims(requestId);
  const files = z
    .array(z.object({ path: z.string().min(1).max(500) }))
    .parse(
      await invokeUntypedRpc(
        privilegedClient,
        'support_ticket_retention_files_list',
        { p_today: periodKey },
      ),
    );
  const paths = [...new Set(files.map(({ path }) => path))];
  for (let offset = 0; offset < paths.length; offset += 100) {
    const { error } = await privilegedClient.storage
      .from('support-files')
      .remove(paths.slice(offset, offset + 100));
    if (error) throw new Error('Could not remove expired support screenshots.');
  }
  await invokeUntypedRpc(privilegedClient, 'support_ticket_retention_run', {
    p_today: periodKey,
  });
  if (expired > 0) {
    await sendDeveloperAlert(
      `${expired} Homeish support ticket${expired === 1 ? '' : 's'} could not reach Zoho`,
      'Open the Developer Console support tickets page to review the retry failures.',
    );
  }
}

export async function prepareSupportErasurePrivileged(userId: string) {
  const contacts = z
    .array(z.object({ provider_contact_id: z.string() }))
    .parse(
      await invokeUntypedRpc(
        privilegedClient,
        'support_ticket_erasure_contacts',
        { p_user_id: userId },
      ),
    );
  if (contacts.length === 0) {
    await invokeUntypedRpc(privilegedClient, 'support_ticket_erasure_prepare', {
      p_user_id: userId,
      p_provider_contact_id: null,
    });
  } else {
    for (const { provider_contact_id } of contacts) {
      await invokeUntypedRpc(
        privilegedClient,
        'support_ticket_erasure_prepare',
        { p_user_id: userId, p_provider_contact_id: provider_contact_id },
      );
    }
  }
  const fileRows = z
    .array(z.object({ path: z.string().min(1).max(500) }))
    .parse(
      await invokeUntypedRpc(
        privilegedClient,
        'support_ticket_erasure_files_list',
        { p_user_id: userId },
      ),
    );
  const paths = [...new Set(fileRows.map(({ path }) => path))];
  for (let offset = 0; offset < paths.length; offset += 100) {
    const { error } = await privilegedClient.storage
      .from('support-files')
      .remove(paths.slice(offset, offset + 100));
    if (error) throw new Error('Could not remove erased support screenshots.');
  }
  await invokeUntypedRpc(
    privilegedClient,
    'support_ticket_erasure_files_complete',
    { p_paths: paths },
  );
}
