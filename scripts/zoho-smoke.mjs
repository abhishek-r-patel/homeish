// Verify the configured Zoho Desk India integration with one disposable beta ticket.
import { randomUUID } from 'node:crypto';

const ALLOW_FLAG = '--allow-real-zoho';
if (!process.argv.includes(ALLOW_FLAG)) {
  throw new Error(
    `Refusing to call Zoho without the explicit ${ALLOW_FLAG} flag.`,
  );
}

const required = [
  'ZOHO_DESK_CLIENT_ID',
  'ZOHO_DESK_CLIENT_SECRET',
  'ZOHO_DESK_REFRESH_TOKEN',
  'ZOHO_DESK_ORG_ID',
  'ZOHO_DESK_DEPARTMENT_ID',
];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length > 0) {
  throw new Error(`Missing environment variables: ${missing.join(', ')}`);
}
if (process.env.ZOHO_DESK_SUBJECT_PREFIX?.trim() !== '[BETA]') {
  throw new Error('The Zoho smoke check requires the [BETA] subject prefix.');
}
const apiBase = process.env.ZOHO_DESK_API_BASE || 'https://desk.zoho.in';
const accountsUrl = process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.in';
const orgId = process.env.ZOHO_DESK_ORG_ID;
const departmentId = process.env.ZOHO_DESK_DEPARTMENT_ID;
const homeishTicketId = randomUUID();
const requestId = `homeish-beta-smoke-${homeishTicketId}`;
const operations = [];
let ticketId;
let contactId;

async function request(operation, url, init) {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(8_000),
  });
  const weight = Number(
    response.headers.get('X-Rate-Limit-Request-Weight-v3') || 1,
  );
  operations.push({
    operation,
    status: response.status,
    weight: Number.isFinite(weight) && weight > 0 ? weight : 1,
  });
  if (!response.ok) {
    let detail = '';
    try {
      const body = await response.clone().json();
      const errorCode =
        typeof body?.errorCode === 'string' ? ` ${body.errorCode}` : '';
      const errorType =
        typeof body?.errorType === 'string' ? ` ${body.errorType}` : '';
      const fieldName =
        typeof body?.fieldName === 'string' ? ` field=${body.fieldName}` : '';
      const message =
        typeof body?.message === 'string'
          ? ` message=${body.message.slice(0, 180)}`
          : '';
      detail = `${errorCode}${errorType}${fieldName}${message}`;
    } catch {
      detail = '';
    }
    throw new Error(
      `${operation} failed with HTTP ${response.status}.${detail}`,
    );
  }
  if (response.status === 204) return null;
  return response.json();
}

try {
  const tokenBody = new URLSearchParams({
    client_id: process.env.ZOHO_DESK_CLIENT_ID,
    client_secret: process.env.ZOHO_DESK_CLIENT_SECRET,
    grant_type: 'refresh_token',
    refresh_token: process.env.ZOHO_DESK_REFRESH_TOKEN,
  });
  const token = await request(
    'oauth_refresh',
    `${accountsUrl}/oauth/v2/token`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: tokenBody,
    },
  );
  if (
    typeof token !== 'object' ||
    token === null ||
    typeof token.access_token !== 'string'
  ) {
    throw new Error('Zoho did not return an access token.');
  }

  const headers = {
    Authorization: `Zoho-oauthtoken ${token.access_token}`,
    orgId,
    'X-Homeish-Request-Id': requestId,
  };
  const contactEmail = `homeish-beta-${homeishTicketId}@example.test`;
  const contactSearch = await request(
    'contact_find',
    `${apiBase}/api/v1/contacts/search?${new URLSearchParams({
      email: contactEmail,
      fields: 'id,email',
      from: '0',
      limit: '2',
    })}`,
    { method: 'GET', headers },
  );
  const contact = (
    Array.isArray(contactSearch?.data) ? contactSearch.data : []
  ).find(
    (item) =>
      typeof item?.email === 'string' &&
      item.email.toLowerCase() === contactEmail.toLowerCase(),
  );
  if (contact) {
    contactId = String(contact.id);
  } else {
    const createdContact = await request(
      'contact_create',
      `${apiBase}/api/v1/contacts`,
      {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({
          email: contactEmail,
          lastName: 'Homeish Beta Test',
        }),
      },
    );
    contactId = String(createdContact.id);
  }
  const ticket = await request('ticket_create', `${apiBase}/api/v1/tickets`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({
      cf: { cf_homeish_ticket_id: homeishTicketId },
      contactId,
      departmentId,
      description:
        'Synthetic P65 integration check. This ticket is closed immediately.',
      subject: `[BETA] Homeish integration check ${homeishTicketId.slice(0, 8)}`,
    }),
  });
  ticketId = String(ticket.id);
  if (ticket.contactId && String(ticket.contactId) !== contactId) {
    throw new Error('Zoho linked the smoke ticket to an unexpected contact.');
  }

  const png = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0,
    0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 8,
    29, 99, 248, 207, 192, 240, 31, 0, 5, 0, 1, 255, 137, 153, 60, 29, 0, 0, 0,
    0, 73, 69, 78, 68, 174, 66, 96, 130,
  ]);
  const form = new FormData();
  form.append(
    'file',
    new Blob([png], { type: 'image/png' }),
    'homeish-test.png',
  );
  await request(
    'attachment_upload',
    `${apiBase}/api/v1/tickets/${ticketId}/attachments?isPublic=false`,
    { method: 'POST', headers, body: form },
  );

  const readBack = await request(
    'ticket_read',
    `${apiBase}/api/v1/tickets/${ticketId}`,
    { method: 'GET', headers },
  );
  const readHomeishId =
    readBack.cf?.cf_homeish_ticket_id ??
    readBack.customFields?.cf_homeish_ticket_id;
  if (String(readHomeishId) !== homeishTicketId) {
    throw new Error('Zoho did not return the Homeish Ticket ID custom field.');
  }

  console.log(
    `Zoho smoke ticket #${String(readBack.ticketNumber)} was created, attached and read successfully.`,
  );
} finally {
  if (ticketId || contactId) {
    try {
      const tokenBody = new URLSearchParams({
        client_id: process.env.ZOHO_DESK_CLIENT_ID,
        client_secret: process.env.ZOHO_DESK_CLIENT_SECRET,
        grant_type: 'refresh_token',
        refresh_token: process.env.ZOHO_DESK_REFRESH_TOKEN,
      });
      const token = await request(
        'oauth_refresh_cleanup',
        `${accountsUrl}/oauth/v2/token`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: tokenBody,
        },
      );
      const headers = {
        Authorization: `Zoho-oauthtoken ${token.access_token}`,
        orgId,
        'X-Homeish-Request-Id': `${requestId}-cleanup`,
      };
      if (ticketId) {
        await request('ticket_close', `${apiBase}/api/v1/tickets/${ticketId}`, {
          method: 'PATCH',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({ status: 'Closed' }),
        });
      }
      if (contactId) {
        await request(
          'contact_delete',
          `${apiBase}/api/v1/contacts/moveToTrash`,
          {
            method: 'POST',
            headers: { ...headers, 'content-type': 'application/json' },
            body: JSON.stringify({ contactIds: [contactId] }),
          },
        );
      }
    } catch {
      console.error(
        'Zoho smoke cleanup was incomplete. Close the synthetic [BETA] ticket manually.',
      );
      process.exitCode = 1;
    }
  }
}

console.log(
  `Zoho request checks: ${operations
    .map(
      ({ operation, status, weight }) =>
        `${operation}=${status}/${weight} credits`,
    )
    .join(', ')}`,
);
