// Orchestrate validated, idempotent P65 Zoho Desk operations behind one server adapter.
import 'server-only';
import {
  createZohoDeskTicketInputSchema,
  deleteZohoDeskContactInputSchema,
  findZohoDeskTicketInputSchema,
  getZohoDeskTicketInputSchema,
  listZohoDeskTicketsInputSchema,
  uploadZohoDeskScreenshotsInputSchema,
  ZOHO_DESK_HOMEISH_ID_FIELD,
  zohoDeskAttachmentListResponseSchema,
  zohoDeskAttachmentResponseSchema,
  zohoDeskContactListResponseSchema,
  zohoDeskContactResponseSchema,
  zohoDeskTicketListResponseSchema,
  zohoDeskTicketResponseSchema,
  type FindZohoDeskTicketInput,
  type UploadZohoDeskScreenshotsInput,
  type ZohoDeskTicketResponse,
} from './schemas';
import { createZohoDeskHttpClient } from './zoho-desk-http';
import type {
  ZohoDeskAdapter,
  ZohoDeskAdapterOptions,
  ZohoDeskResult,
  ZohoDeskTicket,
  ZohoDeskUsage,
} from './types';

export { createFakeZohoDeskAdapter } from './zoho-desk-fake';
export {
  ZOHO_DESK_FALLBACK_REQUEST_WEIGHTS,
  ZOHO_DESK_REQUEST_TIMEOUT_MS,
  ZOHO_DESK_REQUIRED_SCOPES,
  type CreateZohoDeskTicketResult,
  type ZohoDeskAdapter,
  type ZohoDeskAdapterOptions,
  type ZohoDeskFailureCode,
  type ZohoDeskRequestUsage,
  type ZohoDeskResult,
  type ZohoDeskTicket,
  type ZohoDeskUsage,
} from './types';

function emptyUsage(): ZohoDeskUsage {
  return { creditWeight: 0, requestCount: 0, requests: [] };
}

export function mapZohoDeskStatus(
  ticket: Pick<ZohoDeskTicketResponse, 'status' | 'statusType'>,
): ZohoDeskTicket['status'] {
  if (ticket.statusType === 'Closed') return 'closed';
  if (ticket.statusType === 'On Hold') return 'on_hold';
  if (ticket.statusType === 'Open') return 'open';
  const status = ticket.status?.trim().toLowerCase() ?? '';
  if (status.includes('on hold') || status.includes('hold')) return 'on_hold';
  if (status.includes('closed') || status.includes('resolved')) return 'closed';
  return 'open';
}

function presentTicket(ticket: ZohoDeskTicketResponse): ZohoDeskTicket {
  return {
    contactId: ticket.contactId,
    homeishTicketId: ticket.homeishTicketId,
    id: ticket.id,
    modifiedTime: ticket.modifiedTime,
    number: ticket.number,
    status: mapZohoDeskStatus(ticket),
  };
}

export function createZohoDeskAdapter(
  options: ZohoDeskAdapterOptions = {},
): ZohoDeskAdapter {
  const http = createZohoDeskHttpClient(options);

  async function findInternal(
    input: FindZohoDeskTicketInput,
    accessToken: string,
    usage: ZohoDeskUsage,
  ): Promise<ZohoDeskResult<ZohoDeskTicket | null>> {
    if (!options.departmentId) {
      return { code: 'not_configured', ok: false, usage };
    }
    const url = new URL(`${http.apiBaseUrl}/api/v1/tickets/search`);
    url.searchParams.set('departmentId', options.departmentId);
    url.searchParams.set(
      'fields',
      `id,ticketNumber,status,statusType,modifiedTime,contactId,${ZOHO_DESK_HOMEISH_ID_FIELD}`,
    );
    url.searchParams.set(
      'customField1',
      `${ZOHO_DESK_HOMEISH_ID_FIELD}:${input.homeishTicketId}`,
    );
    url.searchParams.set('from', '0');
    url.searchParams.set('limit', '2');
    const result = await http.request({
      emptyValue: { data: [] },
      headers: http.headers(input.requestId, accessToken),
      method: 'GET',
      operation: 'ticket_find',
      parse: (value) => {
        const parsed = zohoDeskTicketListResponseSchema.safeParse(value);
        return parsed.success ? parsed.data : null;
      },
      retryable: true,
      url: url.toString(),
      usage,
    });
    if (!result.ok) return { ...result, usage };
    const match = result.value.data.find(
      (ticket) => ticket.homeishTicketId === input.homeishTicketId,
    );
    return {
      ok: true,
      usage,
      value: match ? presentTicket(match) : null,
    };
  }

  async function uploadInternal(
    input: UploadZohoDeskScreenshotsInput,
    accessToken: string,
    usage: ZohoDeskUsage,
  ): Promise<ZohoDeskResult<{ skipped: number; uploaded: number }>> {
    if (input.screenshots.length === 0) {
      return { ok: true, usage, value: { skipped: 0, uploaded: 0 } };
    }
    const attachmentsUrl = `${http.apiBaseUrl}/api/v1/tickets/${input.ticketId}/attachments`;
    const existing = await http.request({
      emptyValue: { data: [] },
      headers: http.headers(input.requestId, accessToken),
      method: 'GET',
      operation: 'attachment_list',
      parse: (value) => {
        const parsed = zohoDeskAttachmentListResponseSchema.safeParse(value);
        return parsed.success ? parsed.data : null;
      },
      retryable: true,
      url: `${attachmentsUrl}?limit=100&from=0`,
      usage,
    });
    if (!existing.ok) return { ...existing, usage };
    const existingNames = new Set(
      existing.value.data.map((attachment) => attachment.name),
    );
    let skipped = 0;
    let uploaded = 0;
    for (const screenshot of input.screenshots) {
      if (existingNames.has(screenshot.name)) {
        skipped += 1;
        continue;
      }
      const form = new FormData();
      form.append(
        'file',
        new Blob([new Uint8Array(screenshot.data)], {
          type: screenshot.contentType,
        }),
        screenshot.name,
      );
      const upload = await http.request({
        body: form,
        headers: http.headers(input.requestId, accessToken),
        method: 'POST',
        operation: 'attachment_upload',
        parse: (value) => {
          const parsed = zohoDeskAttachmentResponseSchema.safeParse(value);
          return parsed.success ? parsed.data : null;
        },
        retryable: false,
        url: `${attachmentsUrl}?isPublic=false`,
        usage,
      });
      if (!upload.ok) return { ...upload, usage };
      uploaded += 1;
      existingNames.add(screenshot.name);
    }
    return { ok: true, usage, value: { skipped, uploaded } };
  }

  return {
    async createTicket(input) {
      const usage = emptyUsage();
      const parsed = createZohoDeskTicketInputSchema.safeParse(input);
      if (!parsed.success) return { code: 'invalid_input', ok: false, usage };
      if (!http.configured() || !options.departmentId) {
        return { code: 'not_configured', ok: false, usage };
      }
      const auth = await http.token(usage);
      if (!auth.ok) return { ...auth, usage };
      const contactSearchUrl = new URL(
        `${http.apiBaseUrl}/api/v1/contacts/search`,
      );
      contactSearchUrl.searchParams.set('email', parsed.data.contactEmail);
      contactSearchUrl.searchParams.set('fields', 'id,email');
      contactSearchUrl.searchParams.set('from', '0');
      contactSearchUrl.searchParams.set('limit', '2');
      const contactSearch = await http.request({
        emptyValue: { data: [] },
        headers: http.headers(parsed.data.requestId, auth.value.accessToken),
        method: 'GET',
        operation: 'contact_find',
        parse: (value) => {
          const result = zohoDeskContactListResponseSchema.safeParse(value);
          return result.success ? result.data : null;
        },
        retryable: true,
        url: contactSearchUrl.toString(),
        usage,
      });
      if (!contactSearch.ok) return { ...contactSearch, usage };
      let contactId = contactSearch.value.data.find(
        (contact) =>
          contact.email.toLowerCase() ===
          parsed.data.contactEmail.toLowerCase(),
      )?.id;
      if (!contactId) {
        const contactCreate = await http.request({
          body: JSON.stringify({
            email: parsed.data.contactEmail,
            lastName: parsed.data.contactName,
          }),
          headers: {
            ...http.headers(parsed.data.requestId, auth.value.accessToken),
            'content-type': 'application/json',
          },
          method: 'POST',
          operation: 'contact_create',
          parse: (value) => {
            const result = zohoDeskContactResponseSchema.safeParse(value);
            return result.success ? result.data : null;
          },
          retryable: false,
          url: `${http.apiBaseUrl}/api/v1/contacts`,
          usage,
        });
        if (!contactCreate.ok) {
          const recovered = await http.request({
            emptyValue: { data: [] },
            headers: http.headers(
              parsed.data.requestId,
              auth.value.accessToken,
            ),
            method: 'GET',
            operation: 'contact_find',
            parse: (value) => {
              const result = zohoDeskContactListResponseSchema.safeParse(value);
              return result.success ? result.data : null;
            },
            retryable: true,
            url: contactSearchUrl.toString(),
            usage,
          });
          contactId = recovered.ok
            ? recovered.value.data.find(
                (contact) =>
                  contact.email.toLowerCase() ===
                  parsed.data.contactEmail.toLowerCase(),
              )?.id
            : undefined;
          if (!contactId) return { ...contactCreate, usage };
        } else {
          contactId = contactCreate.value.id;
        }
      }
      const subject = options.subjectPrefix
        ? `${options.subjectPrefix.trim()} ${parsed.data.subject}`.trim()
        : parsed.data.subject;
      const created = await http.request({
        body: JSON.stringify({
          category: parsed.data.category,
          cf: {
            [ZOHO_DESK_HOMEISH_ID_FIELD]: parsed.data.homeishTicketId,
          },
          contactId,
          departmentId: options.departmentId,
          description: parsed.data.description,
          subject,
        }),
        headers: {
          ...http.headers(parsed.data.requestId, auth.value.accessToken),
          'content-type': 'application/json',
        },
        method: 'POST',
        operation: 'ticket_create',
        parse: (value) => {
          const result = zohoDeskTicketResponseSchema.safeParse(value);
          return result.success ? presentTicket(result.data) : null;
        },
        retryable: false,
        url: `${http.apiBaseUrl}/api/v1/tickets`,
        usage,
      });
      let ticketResult = created;
      let recovered = false;
      if (
        !ticketResult.ok &&
        (ticketResult.code === 'timeout' ||
          ticketResult.code === 'network' ||
          ticketResult.code === 'invalid_response' ||
          ticketResult.code === 'rate_limited' ||
          ticketResult.code === 'provider')
      ) {
        const found = await findInternal(
          {
            homeishTicketId: parsed.data.homeishTicketId,
            requestId: parsed.data.requestId,
          },
          auth.value.accessToken,
          usage,
        );
        if (found.ok && found.value) {
          ticketResult = { ok: true, value: found.value };
          recovered = true;
        }
      }
      if (!ticketResult.ok) return { ...ticketResult, usage };
      const ticket = ticketResult.value;
      const uploads = await uploadInternal(
        {
          requestId: parsed.data.requestId,
          screenshots: parsed.data.screenshots,
          ticketId: ticket.id,
        },
        auth.value.accessToken,
        usage,
      );
      if (!uploads.ok) return { ...uploads, ticket, usage };
      return {
        ok: true,
        usage,
        value: {
          recovered,
          skippedScreenshots: uploads.value.skipped,
          ticket,
          uploadedScreenshots: uploads.value.uploaded,
        },
      };
    },

    async deleteContact(input) {
      const usage = emptyUsage();
      const parsed = deleteZohoDeskContactInputSchema.safeParse(input);
      if (!parsed.success) return { code: 'invalid_input', ok: false, usage };
      if (!http.configured())
        return { code: 'not_configured', ok: false, usage };
      const auth = await http.token(usage);
      if (!auth.ok) return { ...auth, usage };
      const deleted = await http.request({
        body: JSON.stringify({ contactIds: [parsed.data.contactId] }),
        emptyValue: true,
        headers: {
          ...http.headers(parsed.data.requestId, auth.value.accessToken),
          'content-type': 'application/json',
        },
        method: 'POST',
        operation: 'contact_delete',
        parse: () => true,
        retryable: true,
        url: `${http.apiBaseUrl}/api/v1/contacts/moveToTrash`,
        usage,
      });
      if (!deleted.ok && deleted.code === 'not_found') {
        return {
          ok: true,
          usage,
          value: { alreadyDeleted: true, deleted: false },
        };
      }
      if (!deleted.ok) return { ...deleted, usage };
      return {
        ok: true,
        usage,
        value: { alreadyDeleted: false, deleted: true },
      };
    },

    async findTicketByHomeishId(input) {
      const usage = emptyUsage();
      const parsed = findZohoDeskTicketInputSchema.safeParse(input);
      if (!parsed.success) return { code: 'invalid_input', ok: false, usage };
      if (!http.configured())
        return { code: 'not_configured', ok: false, usage };
      const auth = await http.token(usage);
      if (!auth.ok) return { ...auth, usage };
      return findInternal(parsed.data, auth.value.accessToken, usage);
    },

    async getTicket(input) {
      const usage = emptyUsage();
      const parsed = getZohoDeskTicketInputSchema.safeParse(input);
      if (!parsed.success) return { code: 'invalid_input', ok: false, usage };
      if (!http.configured())
        return { code: 'not_configured', ok: false, usage };
      const auth = await http.token(usage);
      if (!auth.ok) return { ...auth, usage };
      const ticket = await http.request({
        headers: http.headers(parsed.data.requestId, auth.value.accessToken),
        method: 'GET',
        operation: 'ticket_get',
        parse: (value) => {
          const result = zohoDeskTicketResponseSchema.safeParse(value);
          return result.success ? presentTicket(result.data) : null;
        },
        retryable: true,
        url: `${http.apiBaseUrl}/api/v1/tickets/${parsed.data.ticketId}`,
        usage,
      });
      return ticket.ok
        ? { ok: true, usage, value: ticket.value }
        : { ...ticket, usage };
    },

    async listTicketsChangedSince(input) {
      const usage = emptyUsage();
      const parsed = listZohoDeskTicketsInputSchema.safeParse(input);
      if (!parsed.success) return { code: 'invalid_input', ok: false, usage };
      if (!http.configured() || !options.departmentId) {
        return { code: 'not_configured', ok: false, usage };
      }
      const auth = await http.token(usage);
      if (!auth.ok) return { ...auth, usage };
      const tickets: ZohoDeskTicket[] = [];
      const modifiedThrough =
        parsed.data.modifiedThrough ?? http.now().toISOString();
      let from = parsed.data.from;
      for (let page = 1; page <= parsed.data.maxPages; page += 1) {
        const url = new URL(`${http.apiBaseUrl}/api/v1/tickets/search`);
        url.searchParams.set('departmentId', options.departmentId);
        url.searchParams.set('from', String(from));
        url.searchParams.set('limit', String(parsed.data.pageSize));
        url.searchParams.set(
          'modifiedTimeRange',
          `${parsed.data.modifiedSince},${modifiedThrough}`,
        );
        url.searchParams.set('sortBy', 'modifiedTime');
        url.searchParams.set(
          'fields',
          `id,ticketNumber,status,statusType,modifiedTime,contactId,${ZOHO_DESK_HOMEISH_ID_FIELD}`,
        );
        const response = await http.request({
          emptyValue: { data: [] },
          headers: http.headers(parsed.data.requestId, auth.value.accessToken),
          method: 'GET',
          operation: 'ticket_list',
          parse: (value) => {
            const result = zohoDeskTicketListResponseSchema.safeParse(value);
            return result.success ? result.data : null;
          },
          retryable: true,
          url: url.toString(),
          usage,
        });
        if (!response.ok) return { ...response, usage };
        tickets.push(...response.value.data.map(presentTicket));
        from += response.value.data.length;
        if (response.value.data.length < parsed.data.pageSize) {
          return {
            ok: true,
            usage,
            value: { nextFrom: null, pages: page, tickets },
          };
        }
        if (page === parsed.data.maxPages) {
          return {
            ok: true,
            usage,
            value: { nextFrom: from, pages: page, tickets },
          };
        }
      }
      return { code: 'provider', ok: false, usage };
    },

    async uploadMissingScreenshots(input) {
      const usage = emptyUsage();
      const parsed = uploadZohoDeskScreenshotsInputSchema.safeParse(input);
      if (!parsed.success) return { code: 'invalid_input', ok: false, usage };
      if (!http.configured())
        return { code: 'not_configured', ok: false, usage };
      const auth = await http.token(usage);
      if (!auth.ok) return { ...auth, usage };
      return uploadInternal(parsed.data, auth.value.accessToken, usage);
    },
  };
}
