// Verify P65 support ticket authorization, visibility, delivery state and retention.
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

interface SupportFixture {
  societyId: string;
  otherSocietyId: string;
  adminId: string;
  committeeId: string;
  residentId: string;
  supervisorId: string;
  guardId: string;
  outsiderId: string;
  developerId: string;
  developerSessionId: string;
}

describe.skipIf(!hasDatabase)('P65 support ticket database contracts', () => {
  let database: TestDatabase | undefined;

  afterEach(async () => {
    await database?.drop();
    database = undefined;
  });

  async function fixture(): Promise<SupportFixture> {
    database = await createTestDatabase();
    return database.asSuperuser(async (client) => {
      const identities = await Promise.all(
        [
          'p65-admin',
          'p65-committee',
          'p65-resident',
          'p65-supervisor',
          'p65-guard',
          'p65-outsider',
          'p65-developer',
        ].map(async (name) => [
          name,
          await newAuthUser(client, `${name}@example.test`),
        ]),
      );
      const ids = Object.fromEntries(identities);
      await client.query(
        `insert into public.profiles (id, email, full_name)
         values
           ($1, 'p65-admin@example.test', 'P65 Admin'),
           ($2, 'p65-committee@example.test', 'P65 Committee'),
           ($3, 'p65-resident@example.test', 'P65 Resident'),
           ($4, 'p65-supervisor@example.test', 'P65 Supervisor'),
           ($5, 'p65-guard@example.test', 'P65 Guard'),
           ($6, 'p65-outsider@example.test', 'P65 Outsider'),
           ($7, 'p65-developer@example.test', 'P65 Developer')`,
        [
          ids['p65-admin'],
          ids['p65-committee'],
          ids['p65-resident'],
          ids['p65-supervisor'],
          ids['p65-guard'],
          ids['p65-outsider'],
          ids['p65-developer'],
        ],
      );
      const societies = (
        await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('P65 Society', $1::uuid), ('P65 Other Society', $2::uuid)
           returning id`,
          [ids['p65-admin'], ids['p65-developer']],
        )
      ).rows;
      await client.query(
        `insert into public.memberships (society_id, user_id, roles, status)
         values
           ($1, $2, ARRAY['admin']::text[], 'active'),
           ($1, $3, ARRAY['committee']::text[], 'active'),
           ($1, $4, ARRAY['resident']::text[], 'active'),
           ($1, $5, ARRAY['hk_supervisor']::text[], 'active'),
           ($1, $6, ARRAY['guard']::text[], 'active'),
           ($1, $7, ARRAY['admin']::text[], 'active'),
           ($8, $7, ARRAY['admin']::text[], 'active')`,
        [
          societies[0]!.id,
          ids['p65-admin'],
          ids['p65-committee'],
          ids['p65-resident'],
          ids['p65-supervisor'],
          ids['p65-guard'],
          ids['p65-outsider'],
          societies[1]!.id,
        ],
      );
      await client.query(
        'insert into public.developers (user_id) values ($1)',
        [ids['p65-developer']],
      );
      await client.query(
        'update public.platform_support_settings set tickets_paused = false where id = 1',
      );
      const developerSessionId = (
        await client.query<{ id: string }>(
          'insert into auth.sessions (user_id) values ($1) returning id',
          [ids['p65-developer']],
        )
      ).rows[0]!.id;
      return {
        societyId: societies[0]!.id,
        otherSocietyId: societies[1]!.id,
        adminId: ids['p65-admin']!,
        committeeId: ids['p65-committee']!,
        residentId: ids['p65-resident']!,
        supervisorId: ids['p65-supervisor']!,
        guardId: ids['p65-guard']!,
        outsiderId: ids['p65-outsider']!,
        developerId: ids['p65-developer']!,
        developerSessionId,
      };
    });
  }

  async function createTicket(
    data: SupportFixture,
    actorId: string,
    options: {
      forUserId?: string | null;
      forGuard?: boolean;
      requestId?: string;
      paths?: string[];
    } = {},
  ) {
    return database!.asRole(
      'authenticated',
      { sub: actorId },
      (client) =>
        client.query<{ id: string; for_user_id: string | null }>(
          `select result.id, result.for_user_id
           from public.support_ticket_create(
             $1::uuid, 'bug', 'Problem with a screen',
                 'Synthetic details only.',
                 '{"screen":"/fixture","module":null,"app_version":"test","browser":"synthetic","reference_id":null,"role":"member"}'::jsonb,
                 $2::text[],
             $3::uuid, $4::boolean, $5::uuid
           ) as result`,
          [
            data.societyId,
            options.paths ?? [],
            options.forUserId ?? null,
            options.forGuard ?? false,
            options.requestId ?? randomUUID(),
          ],
        ),
      { commit: true },
    );
  }

  it('enforces roles, on-behalf ownership, idempotency and both daily quotas', async () => {
    const data = await fixture();
    const requestId = randomUUID();
    const first = await createTicket(data, data.adminId, {
      forUserId: data.residentId,
      requestId,
    });
    const repeated = await createTicket(data, data.adminId, {
      forUserId: data.residentId,
      requestId,
    });
    expect(repeated.rows[0]!.id).toBe(first.rows[0]!.id);

    const committee = await createTicket(data, data.committeeId, {
      forUserId: data.supervisorId,
    });
    expect(committee.rows[0]!.for_user_id).toBe(data.supervisorId);

    await createTicket(data, data.committeeId, { forGuard: true });
    expect(
      (
        await dbError(
          createTicket(data, data.guardId, { requestId: randomUUID() }),
        )
      ).code,
    ).toBe('42501');
    expect(
      (
        await dbError(
          createTicket(data, data.residentId, {
            forUserId: data.supervisorId,
          }),
        )
      ).code,
    ).toBe('42501');
    expect(
      (
        await dbError(
          createTicket(data, data.adminId, { forUserId: data.outsiderId }),
        )
      ).code,
    ).toBe('42501');

    for (let index = 1; index < 5; index += 1) {
      await createTicket(data, data.adminId, { forUserId: data.residentId });
    }
    expect(
      (
        await dbError(
          createTicket(data, data.adminId, { forUserId: data.residentId }),
        )
      ).code,
    ).toBe('54000');

    await database!.asSuperuser(async (client) => {
      const existing = Number(
        (
          await client.query<{ count: string }>(
            'select count(*) from public.support_tickets where society_id = $1',
            [data.societyId],
          )
        ).rows[0]!.count,
      );
      const values = Array.from({ length: 20 - existing }, (_, index) => {
        return `(
          $1, $2, 'bug', 'Society quota ${index}', 'Synthetic quota row.',
          '{}'::jsonb, gen_random_uuid()
        )`;
      }).join(',');
      await client.query(
        `insert into public.support_tickets (
           society_id, created_by, category, subject, description, context,
           client_request_id
         ) values ${values}`,
        [data.societyId, data.outsiderId],
      );
    });
    expect((await dbError(createTicket(data, data.adminId))).code).toBe(
      '54000',
    );
  });

  it('gives creators and beneficiaries full rows while summary is field-exact', async () => {
    const data = await fixture();
    const created = await createTicket(data, data.adminId, {
      forUserId: data.residentId,
    });
    const ticketId = created.rows[0]!.id;

    const creatorRows = await database!.asRole(
      'authenticated',
      { sub: data.adminId },
      (client) =>
        client.query(
          'select * from public.support_tickets where id = $1::uuid',
          [ticketId],
        ),
    );
    const beneficiaryRows = await database!.asRole(
      'authenticated',
      { sub: data.residentId },
      (client) =>
        client.query(
          'select * from public.support_tickets where id = $1::uuid',
          [ticketId],
        ),
    );
    const privateAdminRows = await database!.asRole(
      'authenticated',
      { sub: data.outsiderId },
      (client) =>
        client.query(
          'select * from public.support_tickets where id = $1::uuid',
          [ticketId],
        ),
    );
    expect(creatorRows.rowCount).toBe(1);
    expect(beneficiaryRows.rowCount).toBe(1);
    expect(privateAdminRows.rowCount).toBe(0);

    await database!.asSuperuser((client) =>
      client.query(
        `update public.societies
         set support_ticket_visibility = 'summary' where id = $1`,
        [data.societyId],
      ),
    );
    const summary = await database!.asRole(
      'authenticated',
      { sub: data.committeeId },
      (client) =>
        client.query(
          'select * from public.support_tickets_society_summary($1::uuid)',
          [data.societyId],
        ),
    );
    expect(Object.keys(summary.rows[0]!)).toEqual([
      'ticket_number',
      'category',
      'status',
      'created_at',
      'updated_at',
    ]);
    expect(summary.rows[0]!.ticket_number).toBeNull();
    const adminUnderSummary = await database!.asRole(
      'authenticated',
      { sub: data.outsiderId },
      (client) =>
        client.query(
          'select * from public.support_tickets where id = $1::uuid',
          [ticketId],
        ),
    );
    expect(adminUnderSummary.rowCount).toBe(0);

    await database!.asSuperuser((client) =>
      client.query(
        `update public.societies
         set support_ticket_visibility = 'full' where id = $1`,
        [data.societyId],
      ),
    );
    const committeeFull = await database!.asRole(
      'authenticated',
      { sub: data.committeeId },
      (client) =>
        client.query(
          'select * from public.support_tickets where id = $1::uuid',
          [ticketId],
        ),
    );
    expect(committeeFull.rowCount).toBe(1);
    const adminBySummary = await database!.asRole(
      'authenticated',
      { sub: data.outsiderId },
      (client) =>
        client.query(
          'select subject from public.support_tickets where id = $1::uuid',
          [ticketId],
        ),
    );
    expect(adminBySummary.rowCount).toBe(1);

    const claims = {
      sub: data.developerId,
      session_id: data.developerSessionId,
      aal: 'aal2',
    };
    await database!.asRole(
      'authenticated',
      claims,
      (client) => client.query('select public.record_developer_mfa()'),
      { commit: true },
    );
    const developer = await database!.asRole(
      'authenticated',
      claims,
      (client) =>
        client.query(
          'select subject from public.developer_support_tickets_list(null, null)',
        ),
    );
    expect(developer.rows.map((row) => row.subject)).toContain(
      'Problem with a screen',
    );
  });

  it('validates private storage ownership, paths and the three-file cap', async () => {
    const data = await fixture();
    const bucket = await database!.asSuperuser((client) =>
      client.query(
        `select public, file_size_limit, allowed_mime_types
         from storage.buckets where id = 'support-files'`,
      ),
    );
    expect(bucket.rows[0]).toMatchObject({
      public: false,
      file_size_limit: '5242880',
      allowed_mime_types: ['image/jpeg', 'image/png'],
    });

    const paths = Array.from(
      { length: 3 },
      (_, index) =>
        `${data.societyId}/support/${data.adminId}/${randomUUID()}.${
          index === 1 ? 'png' : 'jpg'
        }`,
    );
    await database!.asRole(
      'authenticated',
      { sub: data.adminId },
      async (client) => {
        for (const [index, path] of paths.entries()) {
          await client.query(
            `insert into storage.objects (bucket_id, name, owner, metadata)
             values ('support-files', $1, $2::uuid, $3::jsonb)`,
            [
              path,
              data.adminId,
              JSON.stringify({
                mimetype: index === 1 ? 'image/png' : 'image/jpeg',
                size: 128,
              }),
            ],
          );
        }
      },
      { commit: true },
    );
    const created = await createTicket(data, data.adminId, { paths });
    const ticketId = created.rows[0]!.id;
    expect(
      (
        await database!.asSuperuser((client) =>
          client.query(
            `select count(*)::integer as count
             from public.support_ticket_files where ticket_id = $1::uuid`,
            [ticketId],
          ),
        )
      ).rows[0]!.count,
    ).toBe(3);

    const anonRead = await database!.asRole('anon', null, (client) =>
      client.query(
        `select id from storage.objects
         where bucket_id = 'support-files'`,
      ),
    );
    expect(anonRead.rows).toEqual([]);
    expect(
      (
        await dbError(
          database!.asRole('authenticated', { sub: data.guardId }, (client) =>
            client.query(
              `insert into storage.objects
                   (bucket_id, name, owner) values ('support-files', $1, $2)`,
              [
                `${data.societyId}/support/${data.guardId}/${randomUUID()}.jpg`,
                data.guardId,
              ],
            ),
          ),
        )
      ).code,
    ).toBe('42501');
    expect(
      (
        await dbError(
          createTicket(data, data.adminId, {
            paths: [`${data.societyId}/admin/not-a-support-path.jpg`],
          }),
        )
      ).code,
    ).toBe('22023');
    expect(
      (
        await dbError(
          database!.asSuperuser((client) =>
            client.query(
              `insert into public.support_ticket_files
                 (ticket_id, society_id, path, content_type, size_bytes)
               values ($1, $2, $3, 'image/jpeg', 10)`,
              [
                ticketId,
                data.societyId,
                `${data.societyId}/support/${data.adminId}/${randomUUID()}.jpg`,
              ],
            ),
          ),
        )
      ).code,
    ).toBe('54000');
  });

  it('claims send work once and records credits, cursors, erasure and retention safely', async () => {
    const data = await fixture();
    const created = await createTicket(data, data.residentId);
    const ticketId = created.rows[0]!.id;
    const firstClaim = randomUUID();

    const claimed = await database!.asRole(
      'service_role',
      null,
      (client) =>
        client.query<{ id: string; send_attempts: number }>(
          `select result.id, result.send_attempts
           from public.support_ticket_send_claim(
             $1::uuid, $2::uuid, false
           ) as result`,
          [ticketId, firstClaim],
        ),
      { commit: true },
    );
    expect(claimed.rows[0]!.send_attempts).toBe(1);
    expect(
      (
        await dbError(
          database!.asRole('service_role', null, (client) =>
            client.query(
              `select public.support_ticket_send_claim(
                 $1::uuid, $2::uuid, false
               )`,
              [ticketId, randomUUID()],
            ),
          ),
        )
      ).code,
    ).toBe('55P03');
    await database!.asRole(
      'service_role',
      null,
      (client) =>
        client.query(
          `select public.support_ticket_send_complete(
             $1::uuid, $2::uuid, 'zoho-id-1', '1042', 'contact-1'
           )`,
          [ticketId, firstClaim],
        ),
      { commit: true },
    );
    await database!.asRole(
      'service_role',
      null,
      (client) =>
        client.query(
          `select public.support_ticket_sync_status(
             $1::uuid, 'closed', '2026-01-01T00:00:00Z'
           )`,
          [ticketId],
        ),
      { commit: true },
    );

    const credits = await database!.asRole(
      'service_role',
      null,
      (client) =>
        client.query(
          'select * from public.support_zoho_credit_record(3999, 5000)',
        ),
      { commit: true },
    );
    expect(credits.rows[0]).toMatchObject({
      used_credits: 3999,
      may_refresh: true,
      threshold_crossed: false,
    });
    const crossing = await database!.asRole(
      'service_role',
      null,
      (client) =>
        client.query(
          'select * from public.support_zoho_credit_record(1, 5000)',
        ),
      { commit: true },
    );
    expect(crossing.rows[0]).toMatchObject({
      used_credits: 4000,
      may_refresh: false,
      threshold_crossed: true,
    });
    const cursor = await database!.asRole(
      'service_role',
      null,
      (client) =>
        client.query(
          `select * from public.support_sync_cursor_advance(
             '2027-01-02T00:00:00Z'::timestamptz, 0, true
           )`,
        ),
      { commit: true },
    );
    expect(new Date(cursor.rows[0]!.last_modified_at).toISOString()).toBe(
      '2027-01-02T00:00:00.000Z',
    );

    await database!.asRole(
      'service_role',
      null,
      (client) =>
        client.query(
          `select public.support_ticket_erasure_prepare(
             $1::uuid, 'contact-1'
           )`,
          [data.residentId],
        ),
      { commit: true },
    );
    const erased = await database!.asSuperuser((client) =>
      client.query(
        `select subject, description, context
         from public.support_tickets where id = $1::uuid`,
        [ticketId],
      ),
    );
    expect(erased.rows[0]).toEqual({
      subject: '[Anonymized]',
      description: '[Anonymized]',
      context: {},
    });
    const erasureClaim = randomUUID();
    const retry = await database!.asRole(
      'service_role',
      null,
      (client) =>
        client.query('select * from public.support_erasure_claim($1::uuid)', [
          erasureClaim,
        ]),
      { commit: true },
    );
    expect(retry.rows).toHaveLength(1);
    await database!.asRole(
      'service_role',
      null,
      (client) =>
        client.query(
          'select public.support_erasure_complete($1::uuid, $2::uuid)',
          [retry.rows[0]!.id, erasureClaim],
        ),
      { commit: true },
    );

    await database!.asSuperuser((client) =>
      client.query(
        `update public.support_tickets
         set updated_at = '2023-01-01T00:00:00Z',
             closed_at = '2023-01-01T00:00:00Z'
         where id = $1::uuid`,
        [ticketId],
      ),
    );
    const retention = await database!.asRole(
      'service_role',
      null,
      (client) =>
        client.query<{ result: Record<string, unknown> }>(
          `select public.support_ticket_retention_run(
             '2026-01-01'::date
           ) as result`,
        ),
      { commit: true },
    );
    expect(retention.rows[0]!.result.ticketsDeleted).toBe(1);
  });
});
