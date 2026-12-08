// Verify the isolated P65 Zoho Desk boundary without network or live data.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { parseServerEnvironment } from '../../src/core/config/env-schema';
import {
  createFakeZohoDeskAdapter,
  createZohoDeskAdapter,
  mapZohoDeskStatus,
  ZOHO_DESK_REQUEST_TIMEOUT_MS,
  ZOHO_DESK_REQUIRED_SCOPES,
  type ZohoDeskAdapterOptions,
} from '../../src/core/support/zoho-desk';
import {
  ZOHO_DESK_HOMEISH_ID_FIELD,
  type CreateZohoDeskTicketInput,
} from '../../src/core/support/schemas';

const HOMEISH_TICKET_ID = 'c0d55fc3-0751-4b79-86c1-5b3e25942392';
const REQUEST_ID = 'request-zoho-support';
const NOW = new Date('2026-12-08T09:00:00.000Z');
const WEIGHT_HEADER = 'X-Rate-Limit-Request-Weight-v3';

function adapterOptions(
  fetcher: typeof fetch,
  overrides: Partial<ZohoDeskAdapterOptions> = {},
): ZohoDeskAdapterOptions {
  return {
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    departmentId: '22222222222222',
    fetcher,
    orgId: '11111111111111',
    refreshToken: 'test-refresh-token',
    ...overrides,
  };
}

function ticket(
  overrides: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> {
  return {
    cf: { [ZOHO_DESK_HOMEISH_ID_FIELD]: HOMEISH_TICKET_ID },
    contactId: '33333333333333',
    id: '44444444444444',
    modifiedTime: '2026-12-08T09:00:00.000Z',
    status: 'Open',
    statusType: 'Open',
    ticketNumber: '12345',
    ...overrides,
  };
}

function createInput(
  overrides: Partial<CreateZohoDeskTicketInput> = {},
): CreateZohoDeskTicketInput {
  return {
    category: 'bug',
    contactEmail: 'person@example.test',
    contactName: 'Test Resident',
    description: 'The screen stopped responding.',
    homeishTicketId: HOMEISH_TICKET_ID,
    requestId: REQUEST_ID,
    screenshots: [],
    subject: 'Unable to continue',
    ...overrides,
  };
}

function requestHeaders(init?: RequestInit): Headers {
  return new Headers(init?.headers);
}

describe('Zoho Desk adapter', () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it('uses only the approved scopes, India endpoints and an expiring token cache', async () => {
    let currentTime = NOW.getTime();
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === 'https://accounts.zoho.in/oauth/v2/token') {
        expect(init?.method).toBe('POST');
        expect(init?.body).toBeInstanceOf(URLSearchParams);
        return Response.json({
          access_token: 'test-access-token',
          expires_in: 60,
        });
      }
      if (url.includes('/api/v1/contacts/search?')) {
        return Response.json({
          data: [{ email: 'person@example.test', id: '33333333333333' }],
        });
      }
      if (url === 'https://desk.zoho.in/api/v1/tickets') {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        expect(body).toMatchObject({
          cf: { [ZOHO_DESK_HOMEISH_ID_FIELD]: HOMEISH_TICKET_ID },
          contactId: '33333333333333',
          departmentId: '22222222222222',
        });
        expect(init?.method).toBe('POST');
        return Response.json(ticket());
      }
      expect(url).toBe('https://desk.zoho.in/api/v1/tickets/44444444444444');
      expect(requestHeaders(init).get('Authorization')).toBe(
        'Zoho-oauthtoken test-access-token',
      );
      expect(requestHeaders(init).get('X-Homeish-Request-Id')).toBe(REQUEST_ID);
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return Response.json(ticket({ status: 'Closed', statusType: 'Closed' }));
    });
    const adapter = createZohoDeskAdapter(
      adapterOptions(fetchMock, {
        now: () => new Date(currentTime),
        tokenExpirySkewMs: 1_000,
      }),
    );

    const created = await adapter.createTicket(createInput());
    const read = await adapter.getTicket({
      requestId: REQUEST_ID,
      ticketId: '44444444444444',
    });
    currentTime += 59_000;
    await adapter.getTicket({
      requestId: REQUEST_ID,
      ticketId: '44444444444444',
    });

    expect(ZOHO_DESK_REQUIRED_SCOPES).toEqual([
      'Desk.tickets.CREATE',
      'Desk.tickets.READ',
      'Desk.tickets.UPDATE',
      'Desk.contacts.CREATE',
      'Desk.contacts.READ',
      'Desk.search.READ',
      'Desk.contacts.DELETE',
    ]);
    expect(ZOHO_DESK_REQUEST_TIMEOUT_MS).toBe(8_000);
    expect(created).toMatchObject({
      ok: true,
      value: { recovered: false, ticket: { status: 'open' } },
    });
    expect(read).toMatchObject({ ok: true, value: { status: 'closed' } });
    expect(
      fetchMock.mock.calls.filter(
        ([url]) => String(url) === 'https://accounts.zoho.in/oauth/v2/token',
      ),
    ).toHaveLength(2);
  });

  it('recovers an ambiguous create and uploads only screenshots still missing', async () => {
    const uploaded = new FormData();
    const requests: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      requests.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.endsWith('/oauth/v2/token')) {
        return Response.json({
          access_token: 'test-access-token',
          expires_in: 3600,
        });
      }
      if (url.includes('/contacts/search?')) {
        return Response.json({ data: [] });
      }
      if (url.endsWith('/api/v1/contacts') && init?.method === 'POST') {
        return Response.json({
          email: 'person@example.test',
          id: '33333333333333',
        });
      }
      if (url.endsWith('/api/v1/tickets') && init?.method === 'POST') {
        throw new DOMException('timeout', 'AbortError');
      }
      if (url.includes('/tickets/search?')) {
        return Response.json({ data: [ticket()] });
      }
      if (url.includes('/attachments?limit=100')) {
        return Response.json({ data: [{ name: 'screen-one.jpg' }] });
      }
      if (init?.body instanceof FormData) {
        for (const [key, value] of init.body) uploaded.append(key, value);
        return Response.json({ name: 'screen-two.png' });
      }
      return new Response('Unexpected request.', { status: 500 });
    });
    const adapter = createZohoDeskAdapter(adapterOptions(fetchMock));

    const result = await adapter.createTicket(
      createInput({
        screenshots: [
          {
            contentType: 'image/jpeg',
            data: new Uint8Array([1, 2]),
            name: 'screen-one.jpg',
          },
          {
            contentType: 'image/png',
            data: new Uint8Array([3, 4]),
            name: 'screen-two.png',
          },
        ],
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      value: {
        recovered: true,
        skippedScreenshots: 1,
        uploadedScreenshots: 1,
      },
    });
    expect(
      requests.filter(
        (request) =>
          request.startsWith('POST ') && request.endsWith('/api/v1/tickets'),
      ),
    ).toHaveLength(1);
    expect(uploaded.get('file')).toBeInstanceOf(File);
    expect(result.usage.requests.map(({ operation }) => operation)).toEqual([
      'oauth_refresh',
      'contact_find',
      'contact_create',
      'ticket_create',
      'ticket_find',
      'attachment_list',
      'attachment_upload',
    ]);
    expect(
      result.usage.requests.find(
        ({ operation }) => operation === 'ticket_create',
      ),
    ).toMatchObject({ creditWeight: 1, source: 'fallback' });
  });

  it('retries one idempotent read for 429 and accounts header or fallback weight', async () => {
    let ticketReads = 0;
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      if (String(input).endsWith('/oauth/v2/token')) {
        return Response.json(
          { access_token: 'test-access-token', expires_in: 3600 },
          { headers: { [WEIGHT_HEADER]: '1' } },
        );
      }
      ticketReads += 1;
      if (ticketReads === 1) {
        return Response.json(
          { detail: 'private provider body' },
          { headers: { [WEIGHT_HEADER]: '7' }, status: 429 },
        );
      }
      return Response.json(ticket(), {
        headers: { [WEIGHT_HEADER]: 'broken-header' },
      });
    });
    const adapter = createZohoDeskAdapter(adapterOptions(fetchMock));

    const result = await adapter.getTicket({
      requestId: REQUEST_ID,
      ticketId: '44444444444444',
    });

    expect(result).toMatchObject({ ok: true, value: { status: 'open' } });
    expect(ticketReads).toBe(2);
    expect(result.usage.requestCount).toBe(3);
    expect(result.usage.creditWeight).toBe(9);
    expect(result.usage.requests.map(({ source }) => source)).toEqual([
      'header',
      'header',
      'fallback',
    ]);
  });

  it('pages ticket changes from one modified-time cursor', async () => {
    let page = 0;
    const pageUrls: URL[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === '/oauth/v2/token') {
        return Response.json({
          access_token: 'test-access-token',
          expires_in: 3600,
        });
      }
      page += 1;
      pageUrls.push(url);
      return Response.json({
        data:
          page === 1
            ? [
                ticket({ id: '44444444444444', ticketNumber: '1' }),
                ticket({
                  id: '55555555555555',
                  status: 'Waiting',
                  statusType: 'On Hold',
                  ticketNumber: '2',
                }),
              ]
            : [
                ticket({
                  id: '66666666666666',
                  status: 'Resolved',
                  statusType: 'Closed',
                  ticketNumber: '3',
                }),
              ],
      });
    });
    const adapter = createZohoDeskAdapter(
      adapterOptions(fetchMock, { now: () => NOW }),
    );

    const result = await adapter.listTicketsChangedSince({
      from: 0,
      maxPages: 3,
      modifiedSince: '2026-12-07T00:00:00.000Z',
      pageSize: 2,
      requestId: REQUEST_ID,
    });

    expect(result).toMatchObject({
      ok: true,
      value: {
        nextFrom: null,
        pages: 2,
        tickets: [
          { status: 'open' },
          { status: 'on_hold' },
          { status: 'closed' },
        ],
      },
    });
    expect(pageUrls.map((url) => url.searchParams.get('from'))).toEqual([
      '0',
      '2',
    ]);
    expect(
      pageUrls.every(
        (url) =>
          url.searchParams.get('sortBy') === 'modifiedTime' &&
          url.searchParams.get('modifiedTimeRange') ===
            '2026-12-07T00:00:00.000Z,2026-12-08T09:00:00.000Z',
      ),
    ).toBe(true);
  });

  it('deletes a contact idempotently without retrying permanent failures', async () => {
    let deletes = 0;
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).endsWith('/oauth/v2/token')) {
        return Response.json({
          access_token: 'test-access-token',
          expires_in: 3600,
        });
      }
      deletes += 1;
      expect(JSON.parse(String(init?.body))).toEqual({
        contactIds: ['33333333333333'],
      });
      if (deletes === 1) return new Response(null, { status: 503 });
      return new Response(null, { status: 204 });
    });
    const adapter = createZohoDeskAdapter(adapterOptions(fetchMock));

    const result = await adapter.deleteContact({
      contactId: '33333333333333',
      requestId: REQUEST_ID,
    });

    expect(result).toMatchObject({
      ok: true,
      value: { alreadyDeleted: false, deleted: true },
    });
    expect(deletes).toBe(2);
  });

  it('never logs credentials, email, subject, description or provider bodies', async () => {
    const logger = vi.fn();
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      if (String(input).endsWith('/oauth/v2/token')) {
        return Response.json({
          access_token: 'secret-access-token',
          expires_in: 3600,
        });
      }
      return Response.json(
        {
          body: 'secret-response-body',
          email: 'person@example.test',
          subject: 'Unable to continue',
        },
        { status: 400 },
      );
    });
    const adapter = createZohoDeskAdapter(
      adapterOptions(fetchMock, { logger }),
    );

    const result = await adapter.createTicket(createInput());
    const logged = JSON.stringify(logger.mock.calls);

    expect(result).toMatchObject({ code: 'invalid_input', ok: false });
    expect(logger).toHaveBeenCalledOnce();
    for (const sensitive of [
      'secret-access-token',
      'test-refresh-token',
      'person@example.test',
      'Unable to continue',
      'The screen stopped responding.',
      'secret-response-body',
    ]) {
      expect(logged).not.toContain(sensitive);
    }
  });

  it('rejects non-India endpoint overrides and exports an in-memory fake', async () => {
    expect(() =>
      createZohoDeskAdapter({
        apiBaseUrl: 'https://desk.zoho.com',
      }),
    ).toThrow('India endpoint');

    const fake = createFakeZohoDeskAdapter();
    const created = await fake.createTicket(createInput());
    expect(created).toMatchObject({
      ok: true,
      value: { ticket: { homeishTicketId: HOMEISH_TICKET_ID } },
    });
  });

  it('maps Zoho status types to the three Homeish states', () => {
    expect(mapZohoDeskStatus({ status: 'Open', statusType: 'Open' })).toBe(
      'open',
    );
    expect(
      mapZohoDeskStatus({ status: 'Waiting', statusType: 'On Hold' }),
    ).toBe('on_hold');
    expect(
      mapZohoDeskStatus({ status: 'Resolved', statusType: 'Closed' }),
    ).toBe('closed');
    expect(
      mapZohoDeskStatus({ status: 'Custom pending', statusType: null }),
    ).toBe('open');
  });
});

describe('Zoho Desk environment names', () => {
  const localEnvironment = {
    APP_VERSION: '0.1.0-local',
    GUARD_SESSION_SECRET: 'replace-with-local-guard-session-secret-32-chars',
    NEXT_PUBLIC_APP_ENV: 'local',
    NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'local-anon-placeholder',
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'local-vapid-public-placeholder',
    RATE_LIMIT_HASH_SALT: 'replace-with-local-rate-limit-salt-32-characters',
    SUPABASE_SERVICE_ROLE_KEY: 'local-service-role-placeholder',
    VAPID_PRIVATE_KEY: 'local-vapid-private-placeholder',
    VAPID_SUBJECT: 'mailto:developer@example.test',
  };

  it('keeps every Zoho setting optional until P65.2 and validates supplied names', () => {
    expect(
      parseServerEnvironment(localEnvironment).server.ZOHO_DESK_CLIENT_ID,
    ).toBeUndefined();
    expect(
      parseServerEnvironment({
        ...localEnvironment,
        ZOHO_ACCOUNTS_URL: 'https://accounts.zoho.in',
        ZOHO_DESK_API_BASE: 'https://desk.zoho.in',
        ZOHO_DESK_CLIENT_ID: 'test-client-id',
        ZOHO_DESK_CLIENT_SECRET: 'test-client-secret',
        ZOHO_DESK_DAILY_CREDITS: '5000',
        ZOHO_DESK_DEPARTMENT_ID: '22222222222222',
        ZOHO_DESK_ORG_ID: '11111111111111',
        ZOHO_DESK_REFRESH_TOKEN: 'test-refresh-token',
        ZOHO_DESK_SUBJECT_PREFIX: '[BETA]',
      }).server,
    ).toMatchObject({
      ZOHO_DESK_CLIENT_ID: 'test-client-id',
      ZOHO_DESK_DAILY_CREDITS: 5000,
    });
  });

  it('rejects an invalid daily credit allowance', () => {
    expect(() =>
      parseServerEnvironment({
        ...localEnvironment,
        ZOHO_DESK_DAILY_CREDITS: '0',
      }),
    ).toThrow('ZOHO_DESK_DAILY_CREDITS');
  });
});
