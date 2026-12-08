// Read P65 support state through schema-validated, permission-checked RPCs.
import 'server-only';
import { z } from 'zod';
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { AppError, ValidationError } from '../errors';
import type { RequestContext } from '../tenancy/request-context';
import {
  supportBeneficiarySchema,
  supportSummarySchema,
  supportTicketFileSchema,
  supportTicketRowSchema,
  supportWorkspaceSchema,
  type SupportTicketRow,
} from './support-schemas';

function requireSupportContext(context: RequestContext): string {
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (!context.roles.some((role) => role !== 'guard')) {
    throw new AppError('FORBIDDEN', {
      message:
        'Ask your society admin or committee member to raise a support ticket for you.',
    });
  }
  return context.societyId;
}

async function supportRpc<T>(
  context: RequestContext,
  name: string,
  args: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  let result: unknown;
  try {
    result = await invokeUntypedRpc<unknown>(context.db, name, args);
  } catch (error) {
    const code =
      error instanceof Error &&
      typeof error.cause === 'object' &&
      error.cause !== null &&
      'code' in error.cause
        ? String(error.cause.code)
        : '';
    if (code === '42501') throw new AppError('FORBIDDEN');
    if (code === 'P0002') throw new AppError('NOT_FOUND');
    if (code === '54000') throw new AppError('RATE_LIMITED');
    if (code === '22023' || code === '23514') {
      throw new ValidationError({
        form: 'Check the support ticket details and try again.',
      });
    }
    throw error;
  }
  return schema.parse(result);
}

export async function readSupportWorkspace(context: RequestContext) {
  const societyId = requireSupportContext(context);
  return supportRpc(
    context,
    'support_ticket_workspace',
    { p_society_id: societyId },
    z
      .array(supportWorkspaceSchema)
      .length(1)
      .transform(([value]) => value!),
  );
}

export async function readSupportBeneficiaries(context: RequestContext) {
  requireSupportContext(context);
  if (!context.roles.some((role) => role === 'admin' || role === 'committee')) {
    return [];
  }
  return supportRpc(
    context,
    'support_ticket_beneficiaries',
    { p_society_id: context.societyId },
    z.array(supportBeneficiarySchema),
  );
}

export async function readMySupportTickets(context: RequestContext) {
  const societyId = requireSupportContext(context);
  return supportRpc(
    context,
    'support_tickets_my_list',
    { p_society_id: societyId },
    z.array(supportTicketRowSchema),
  );
}

export async function readSocietySupportTickets(
  context: RequestContext,
  visibility: 'private' | 'summary' | 'full',
) {
  const societyId = requireSupportContext(context);
  if (
    visibility === 'private' ||
    !context.roles.some((role) => role === 'admin' || role === 'committee')
  ) {
    return { full: [] as SupportTicketRow[], summaries: [] };
  }
  if (visibility === 'summary') {
    return {
      full: [] as SupportTicketRow[],
      summaries: await supportRpc(
        context,
        'support_tickets_society_summary',
        { p_society_id: societyId },
        z.array(supportSummarySchema),
      ),
    };
  }
  return {
    full: await supportRpc(
      context,
      'support_tickets_society_full',
      { p_society_id: societyId },
      z.array(supportTicketRowSchema),
    ),
    summaries: [],
  };
}

export async function readSupportTicket(
  context: RequestContext,
  ticketId: string,
) {
  const parsedId = uuidInputSchema.safeParse(ticketId);
  if (!parsedId.success) throw new AppError('NOT_FOUND');
  const societyId = requireSupportContext(context);
  return supportRpc(
    context,
    'support_ticket_get',
    { p_society_id: societyId, p_ticket_id: parsedId.data },
    supportTicketRowSchema,
  );
}

export async function readSupportTicketFiles(
  context: RequestContext,
  ticketId: string,
) {
  const parsedId = uuidInputSchema.safeParse(ticketId);
  if (!parsedId.success) throw new AppError('NOT_FOUND');
  const societyId = requireSupportContext(context);
  return supportRpc(
    context,
    'support_ticket_files_list',
    { p_society_id: societyId, p_ticket_id: parsedId.data },
    z.array(supportTicketFileSchema),
  );
}

export async function createStoredSupportTicket(
  context: RequestContext,
  input: {
    category: string;
    subject: string;
    description: string;
    context: Record<string, string | null>;
    filePaths: string[];
    forUserId: string | null;
    forGuard: boolean;
    clientRequestId: string;
  },
) {
  const societyId = requireSupportContext(context);
  return supportRpc(
    context,
    'support_ticket_create',
    {
      p_society_id: societyId,
      p_category: input.category,
      p_subject: input.subject,
      p_description: input.description,
      p_context: input.context,
      p_file_paths: input.filePaths,
      p_for_user_id: input.forUserId,
      p_raise_for_guard: input.forGuard,
      p_client_request_id: input.clientRequestId,
    },
    supportTicketRowSchema,
  );
}

const uuidInputSchema = z.uuid();
