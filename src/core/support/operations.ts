// Orchestrate P65 form, list, detail and on-behalf support operations.
import 'server-only';
import { z } from 'zod';
import { AppError, createRequestId, ValidationError } from '../errors';
import { sendNotificationPushesForRequest } from '../privileged/notification-delivery';
import {
  deliverSupportTicketPrivileged,
  refreshSupportTicketPrivileged,
} from '../privileged/support';
import { buildRequestContext } from '../tenancy/request-context';
import {
  createStoredSupportTicket,
  readMySupportTickets,
  readSocietySupportTickets,
  readSupportBeneficiaries,
  readSupportTicket,
  readSupportTicketFiles,
  readSupportWorkspace,
} from './queries';
import {
  createSupportTicketInputSchema,
  type SupportTicketRow,
} from './support-schemas';

function fieldErrors(error: z.ZodError) {
  return Object.fromEntries(
    error.issues.map((issue) => [
      String(issue.path[0] ?? 'form'),
      issue.message,
    ]),
  );
}

function primaryRole(roles: readonly string[]) {
  return (
    roles.find((role) => role === 'admin') ??
    roles.find((role) => role === 'committee') ??
    roles.find((role) => role === 'hk_supervisor') ??
    roles.find((role) => role === 'resident') ??
    'member'
  );
}

export async function getSupportWorkspace(requestId = createRequestId()) {
  const context = await buildRequestContext(requestId);
  const [workspace, beneficiaries] = await Promise.all([
    readSupportWorkspace(context),
    readSupportBeneficiaries(context),
  ]);
  return {
    ...workspace,
    beneficiaries: beneficiaries.map((person) => ({
      id: person.id,
      name: person.full_name,
      unit: person.unit_label,
    })),
    role: primaryRole(context.roles),
    serviceRequestsEnabled: context.enabledModules.has('service_request'),
  };
}

export async function getMySupportTickets(requestId = createRequestId()) {
  const context = await buildRequestContext(requestId);
  const workspace = await readSupportWorkspace(context);
  const [mine, society] = await Promise.all([
    readMySupportTickets(context),
    readSocietySupportTickets(context, workspace.support_ticket_visibility),
  ]);
  return { mine, society, visibility: workspace.support_ticket_visibility };
}

export async function createSupportTicket(
  input: unknown,
  requestId = createRequestId(),
) {
  const parsed = createSupportTicketInputSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError(fieldErrors(parsed.error));
  const context = await buildRequestContext(requestId);
  if (!['trial', 'active'].includes(context.societyStatus ?? '')) {
    throw new AppError('FORBIDDEN', {
      message:
        'Support tickets cannot be created while this society is suspended or archived.',
    });
  }
  const created = await createStoredSupportTicket(context, {
    ...parsed.data,
    context: {
      screen: parsed.data.context.screen,
      module: parsed.data.context.module,
      app_version: parsed.data.context.appVersion,
      browser: parsed.data.context.browser,
      reference_id: parsed.data.context.referenceId,
      role: primaryRole(context.roles),
    },
  });
  const [delivered] = await Promise.all([
    deliverSupportTicketPrivileged(created.id, requestId),
    parsed.data.forUserId
      ? sendNotificationPushesForRequest(parsed.data.clientRequestId)
      : Promise.resolve(null),
  ]);
  return delivered ?? created;
}

function needsRefresh(ticket: SupportTicketRow) {
  if (!ticket.zoho_ticket_id || !ticket.last_synced_at) return true;
  return (
    ['open', 'on_hold'].includes(ticket.status) &&
    Date.now() - Date.parse(ticket.last_synced_at) >= 10 * 60_000
  );
}

export async function getSupportTicket(
  ticketId: string,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  let ticket = await readSupportTicket(context, ticketId);
  if (ticket.status === 'not_sent') {
    const sent = await deliverSupportTicketPrivileged(ticket.id, requestId);
    ticket = sent ?? ticket;
  } else if (needsRefresh(ticket)) {
    const refreshed = await refreshSupportTicketPrivileged(
      ticket.id,
      requestId,
    );
    ticket = refreshed ?? ticket;
  }
  const files = await readSupportTicketFiles(context, ticket.id);
  const filesWithUrls = await Promise.all(
    files.map(async (file) => {
      const { data, error } = await context.db.storage
        .from('support-files')
        .createSignedUrl(file.path, 300);
      if (error || !data) {
        return { id: file.id, signedUrl: null };
      }
      return { id: file.id, signedUrl: data.signedUrl };
    }),
  );
  return { ticket, files: filesWithUrls };
}
