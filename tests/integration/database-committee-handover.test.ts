// Verify P81 committee terms, appointments, privacy, continuity and role separation.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

type Role =
  | 'admin'
  | 'committee'
  | 'resident'
  | 'otherAdmin'
  | 'independentAdmin'
  | 'foreignAdmin';

interface Register {
  can_manage: boolean;
  terms: {
    id: string;
    title: string;
    appointments: {
      id: string;
      post_name: string;
      holder_membership_id: string | null;
      holder_name: string | null;
      management_role: string;
      state: string;
      version: number;
    }[];
  }[];
}

interface Transfer {
  id: string;
  version: number;
  inventory_version: number;
  inventory_prepared_at: string | null;
  parties: {
    id: string;
    membership_id: string;
    party_role: string;
  }[];
  sections: {
    id: string;
    section_key: string;
    responsible_membership_id: string | null;
    state: string;
    version: number;
    items: {
      id: string;
      availability: string;
      version: number;
    }[];
  }[];
}

describe.skipIf(!hasDatabase)('database committee handover (P81)', () => {
  let database: TestDatabase;
  let societyId: string;
  let foreignSocietyId: string;
  let users: Record<Role, string>;
  let memberships: Record<Role, string>;

  const as = <T>(role: Role, fn: (client: Client) => Promise<T>) =>
    database.asRole('authenticated', { sub: users[role] }, fn, {
      commit: true,
    });

  const rpc = <T>(role: Role, sql: string, args: unknown[]) =>
    as(role, async (client) => {
      const result = await client.query<{ result: T }>(sql, args);
      return result.rows[0]!.result;
    });

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      users = {} as Record<Role, string>;
      memberships = {} as Record<Role, string>;
      for (const role of [
        'admin',
        'committee',
        'resident',
        'otherAdmin',
        'independentAdmin',
        'foreignAdmin',
      ] as const) {
        users[role] = await newAuthUser(
          client,
          `p81-${role.toLowerCase()}@example.test`,
        );
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, $3)`,
          [
            users[role],
            `p81-${role.toLowerCase()}@example.test`,
            `P81 ${role}`,
          ],
        );
      }
      societyId = (
        await client.query<{ id: string }>(
          `insert into public.societies (
             name, address, city, contact_email, contact_phone, created_by
           ) values (
             'Committee Society', '1 Test Road', 'Pune',
             'office@example.test', '9876543210', $1
           ) returning id`,
          [users.admin],
        )
      ).rows[0]!.id;
      foreignSocietyId = (
        await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('Foreign Committee Society', $1) returning id`,
          [users.foreignAdmin],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.module_configs (society_id, module_key, enabled, settings)
         values
           ($1, 'core', true, '{}'),
           ($2, 'core', true, '{}')`,
        [societyId, foreignSocietyId],
      );
      const roles = {
        admin: 'admin',
        committee: 'committee',
        resident: 'resident',
        otherAdmin: 'admin',
        independentAdmin: 'admin',
      } as const;
      for (const role of [
        'admin',
        'committee',
        'resident',
        'otherAdmin',
        'independentAdmin',
      ] as const) {
        memberships[role] = (
          await client.query<{ id: string }>(
            `insert into public.memberships (
               society_id, user_id, roles, status
             ) values ($1, $2, ARRAY[$3]::text[], 'active') returning id`,
            [societyId, users[role], roles[role]],
          )
        ).rows[0]!.id;
      }
      memberships.foreignAdmin = (
        await client.query<{ id: string }>(
          `insert into public.memberships (
             society_id, user_id, roles, status
           ) values ($1, $2, ARRAY['admin']::text[], 'active') returning id`,
          [foreignSocietyId, users.foreignAdmin],
        )
      ).rows[0]!.id;
    });
  });

  afterAll(async () => {
    await database?.drop();
  });

  const saveTerm = (
    role: Role,
    termId: string | null,
    values: Partial<{
      title: string;
      startsOn: string;
      endsOn: string | null;
      status: string;
      version: number | null;
      authority: string;
      clientRequestId: string;
    }> = {},
  ) =>
    rpc<string>(
      role,
      `select public.committee_term_save(
        $1, $2, $3, $4::date, $5::date, $6, 'declared_election',
        $7, null, $8, $9, $10
      ) as result`,
      [
        societyId,
        termId,
        values.title ?? '2026-27 Committee',
        values.startsOn ?? '2026-07-01',
        values.endsOn ?? '2027-06-30',
        values.status ?? 'active',
        values.authority ?? 'AGM minutes, item 6',
        values.version ?? null,
        values.clientRequestId ?? randomUUID(),
        randomUUID(),
      ],
    );

  const saveAppointment = (
    role: Role,
    termId: string,
    appointmentId: string | null,
    values: Partial<{
      post: string;
      holder: string | null;
      managementRole: string;
      state: string;
      startsOn: string;
      endsOn: string | null;
      reviewOn: string | null;
      version: number | null;
      authorityKind: string;
      authority: string;
      clientRequestId: string;
    }> = {},
  ) =>
    rpc<string>(
      role,
      `select public.committee_appointment_save(
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11::date,
        $12::date, null, $13, $14, $15
      ) as result`,
      [
        societyId,
        appointmentId,
        termId,
        values.post ?? 'Treasurer',
        values.holder === undefined ? memberships.admin : values.holder,
        values.managementRole ?? 'admin',
        values.state ?? 'active',
        values.authorityKind ?? 'term',
        values.authority ?? 'Term appointment approved in AGM minutes',
        values.startsOn ?? '2026-07-01',
        values.endsOn ?? null,
        values.reviewOn ?? null,
        values.version ?? null,
        values.clientRequestId ?? randomUUID(),
        randomUUID(),
      ],
    );

  it('keeps all committee records behind authenticated RPCs', async () => {
    for (const table of [
      'committee_terms',
      'committee_appointments',
      'committee_appointment_events',
      'committee_transfers',
      'committee_transfer_parties',
      'committee_transfer_sections',
      'committee_transfer_inventory_items',
      'committee_transfer_revisions',
      'committee_settings',
      'committee_review_requests',
      'committee_review_events',
      'committee_transfer_replies',
      'committee_transfer_gaps',
      'committee_custody_checks',
      'committee_transfer_receipt_counters',
      'committee_transfer_receipts',
      'committee_releases',
      'committee_release_items',
      'committee_release_downloads',
    ]) {
      const error = await dbError(
        database.asRole('authenticated', { sub: users.admin }, (client) =>
          client.query(`select * from public.${table}`),
        ),
      );
      expect(error.code).toBe('42501');
    }
  });

  it('allows only active admins to save terms and appointments', async () => {
    expect((await dbError(saveTerm('committee', null))).code).toBe('42501');
    expect((await dbError(saveTerm('resident', null))).code).toBe('42501');
    expect((await dbError(saveTerm('foreignAdmin', null))).code).toBe('42501');

    const termRequest = randomUUID();
    const termId = await saveTerm('admin', null, {
      clientRequestId: termRequest,
    });
    expect(
      await saveTerm('admin', null, {
        clientRequestId: termRequest,
      }),
    ).toBe(termId);
    expect(
      (
        await dbError(
          saveTerm('admin', null, {
            title: 'Different term for the same request',
            clientRequestId: termRequest,
          }),
        )
      ).code,
    ).toBe('23P01');
    const appointmentRequest = randomUUID();
    const appointmentId = await saveAppointment('admin', termId, null, {
      clientRequestId: appointmentRequest,
    });
    expect(appointmentId).toEqual(expect.any(String));
    expect(
      await saveAppointment('admin', termId, null, {
        clientRequestId: appointmentRequest,
      }),
    ).toBe(appointmentId);
    expect(
      (await dbError(saveAppointment('committee', termId, null))).code,
    ).toBe('42501');
  });

  it('exposes the permanent register to committee without grant access', async () => {
    const register = await rpc<Register>(
      'committee',
      'select public.committee_register_get($1) as result',
      [societyId],
    );
    expect(register.can_manage).toBe(false);
    expect(register.terms[0]?.title).toBe('2026-27 Committee');
    expect(register.terms[0]?.appointments).toHaveLength(1);
    expect(register.terms[0]?.appointments[0]).toMatchObject({
      post_name: 'Treasurer',
      holder_name: 'P81 admin',
      holder_membership_id: memberships.admin,
      management_role: 'admin',
      state: 'active',
    });
    const actual = await database.asSuperuser((client) =>
      client.query<{ roles: string[] }>(
        'select roles from public.memberships where id = $1',
        [memberships.admin],
      ),
    );
    expect(actual.rows[0]!.roles).toEqual(['admin']);
  });

  it('rejects overlapping terms, current-post collisions and stale edits', async () => {
    const register = await rpc<Register>(
      'admin',
      'select public.committee_register_get($1) as result',
      [societyId],
    );
    const term = register.terms[0]!;
    expect(
      (
        await dbError(
          saveTerm('admin', null, {
            startsOn: '2026-08-01',
            endsOn: '2027-07-31',
          }),
        )
      ).code,
    ).toBe('23P01');
    expect(
      (
        await dbError(
          saveAppointment('admin', term.id, null, {
            holder: memberships.otherAdmin,
            post: 'treasurer',
          }),
        )
      ).code,
    ).toBe('23P01');
    expect(
      (
        await dbError(
          saveTerm('admin', term.id, {
            version: 99,
            title: 'Stale term',
          }),
        )
      ).code,
    ).toBe('40001');
  });

  it('retains appointment history through vacancy and replacement', async () => {
    const before = await rpc<Register>(
      'admin',
      'select public.committee_register_get($1) as result',
      [societyId],
    );
    const term = before.terms[0]!;
    const appointment = term.appointments[0]!;
    await saveAppointment('admin', term.id, appointment.id, {
      holder: null,
      state: 'vacant',
      authorityKind: 'vacancy',
      authority: 'Vacant after dated resignation on 2026-09-01',
      startsOn: '2026-09-01',
      version: appointment.version,
    });
    const vacant = (
      await rpc<Register>(
        'admin',
        'select public.committee_register_get($1) as result',
        [societyId],
      )
    ).terms[0]!.appointments[0]!;
    await saveAppointment('admin', term.id, vacant.id, {
      holder: memberships.otherAdmin,
      managementRole: 'admin',
      state: 'active',
      authorityKind: 'replacement',
      authority: 'Replacement resolution dated 2026-09-15',
      startsOn: '2026-09-15',
      version: vacant.version,
    });

    const events = await database.asSuperuser((client) =>
      client.query<{ action: string }>(
        `select action
         from public.committee_appointment_events
         where appointment_id = $1
         order by changed_at, id`,
        [appointment.id],
      ),
    );
    expect(events.rows.map((row) => row.action)).toEqual([
      'created',
      'made_vacant',
      'replaced',
    ]);
    const after = (
      await rpc<Register>(
        'admin',
        'select public.committee_register_get($1) as result',
        [societyId],
      )
    ).terms[0]!.appointments[0]!;
    expect(after).toMatchObject({
      holder_membership_id: memberships.otherAdmin,
      state: 'active',
      version: 3,
    });
  });

  it('creates a dated transfer and prepares only safe inventory', async () => {
    const register = await rpc<Register>(
      'admin',
      'select public.committee_register_get($1) as result',
      [societyId],
    );
    const term = register.terms[0]!;
    const outgoing = term.appointments[0]!;
    await saveAppointment('admin', term.id, outgoing.id, {
      holder: memberships.otherAdmin,
      state: 'outgoing',
      startsOn: '2026-09-15',
      endsOn: '2026-10-15',
      reviewOn: '2026-10-15',
      authorityKind: 'replacement',
      authority: 'Authorised training overlap to 15 October 2026',
      version: outgoing.version,
    });
    const incomingId = await saveAppointment('admin', term.id, null, {
      post: 'Treasurer',
      holder: memberships.admin,
      state: 'active',
      authorityKind: 'replacement',
      authority: 'Replacement approved on 15 September 2026',
      startsOn: '2026-09-15',
    });
    const outgoingRefresh = (
      await rpc<Register>(
        'admin',
        'select public.committee_register_get($1) as result',
        [societyId],
      )
    ).terms[0]!.appointments.find(
      (appointment) =>
        appointment.holder_membership_id === memberships.otherAdmin,
    )!;
    const transferId = await rpc<string>(
      'admin',
      `select public.committee_transfer_open(
        $1, $2, $3, $4::date, $5::jsonb, $6, $7
      ) as result`,
      [
        societyId,
        term.id,
        'Treasurer handover',
        '2026-09-30',
        JSON.stringify([
          {
            appointment_id: outgoingRefresh.id,
            membership_id: memberships.otherAdmin,
            party_role: 'outgoing',
          },
          {
            appointment_id: incomingId,
            membership_id: memberships.admin,
            party_role: 'incoming',
          },
        ]),
        randomUUID(),
        randomUUID(),
      ],
    );

    const transfer = await rpc<Transfer>(
      'admin',
      'select public.committee_transfer_get($1, $2) as result',
      [societyId, transferId],
    );
    expect(transfer.parties.map((party) => party.party_role)).toEqual([
      'incoming',
      'outgoing',
    ]);
    expect(transfer.sections.map((section) => section.section_key)).toEqual([
      'access',
      'assets',
      'contracts',
      'custody',
      'finance',
      'open_work',
      'records',
    ]);
    expect(
      (
        await dbError(
          rpc(
            'committee',
            `select public.committee_transfer_get($1, $2) as result`,
            [societyId, transferId],
          ),
        )
      ).code,
    ).toBe('P0002');

    const finance = transfer.sections.find(
      (section) => section.section_key === 'finance',
    )!;
    await rpc<string>(
      'admin',
      `select public.committee_transfer_section_save(
        $1, $2, $3, $4::jsonb, $5, $6
      ) as result`,
      [
        societyId,
        finance.id,
        memberships.admin,
        JSON.stringify({ books: 'Ledger and open deposits' }),
        finance.version,
        randomUUID(),
      ],
    );
    await rpc<string>(
      'admin',
      `select public.committee_transfer_item_save(
        $1, null, $2, 'expense', $3, $4, $5::jsonb, '1',
        'available', null, null, $6, $7
      ) as result`,
      [
        societyId,
        finance.id,
        randomUUID(),
        'Reviewed Accounts ledger',
        JSON.stringify({ period: '2026-04-to-2026-09', currency: 'INR' }),
        randomUUID(),
        randomUUID(),
      ],
    );
    await rpc<string>(
      'admin',
      `select public.committee_transfer_item_save(
        $1, null, $2, 'document', $3, $4, $5::jsonb, '1',
        'restricted', $6, null, $7, $8
      ) as result`,
      [
        societyId,
        finance.id,
        randomUUID(),
        'Bank mandate',
        JSON.stringify({ classification: 'restricted' }),
        'The current viewer cannot open this private record',
        randomUUID(),
        randomUUID(),
      ],
    );
    const beforePrepare = await rpc<Transfer>(
      'admin',
      'select public.committee_transfer_get($1, $2) as result',
      [societyId, transferId],
    );
    const prepared = await rpc<{
      available_count: number;
      unavailable_count: number;
      omitted_count: number;
    }>(
      'admin',
      `select public.committee_transfer_inventory_prepare(
        $1, $2, $3, $4
      ) as result`,
      [societyId, transferId, beforePrepare.version, randomUUID()],
    );
    expect(prepared).toMatchObject({
      available_count: 1,
      unavailable_count: 1,
      omitted_count: 0,
    });
    const afterPrepare = await rpc<Transfer>(
      'admin',
      'select public.committee_transfer_get($1, $2) as result',
      [societyId, transferId],
    );
    expect(afterPrepare.inventory_prepared_at).toEqual(expect.any(String));
    expect(
      afterPrepare.sections.find((section) => section.id === finance.id)?.items,
    ).toHaveLength(2);
  });

  it('requires a different admin for review and distinct party replies for each section', async () => {
    const transferId = await database.asSuperuser(async (client) => {
      const result = await client.query<{ id: string }>(
        `select id
         from public.committee_transfers
         where society_id = $1
         order by created_at desc
         limit 1`,
        [societyId],
      );
      return result.rows[0]!.id;
    });
    const preview = await rpc<{
      affected_count: number;
      affected_transfers: { transfer_id: string; version: number }[];
      version: number;
    }>('admin', 'select public.committee_setting_preview($1, true) as result', [
      societyId,
    ]);
    expect(preview.affected_count).toBe(1);
    const setting = await rpc<{ status: string; review_id: string }>(
      'admin',
      `select public.committee_setting_save(
        $1, true, 'Require a second administrator for open evidence releases',
        $2, $3::jsonb, $4, $5
      ) as result`,
      [
        societyId,
        preview.version,
        JSON.stringify(preview.affected_transfers),
        randomUUID(),
        randomUUID(),
      ],
    );
    expect(setting.status).toBe('review_required');
    expect(
      (
        await dbError(
          rpc(
            'admin',
            `select public.committee_review_decide(
              $1, $2, true, 'Reviewed by the initiating admin', $3
            ) as result`,
            [societyId, setting.review_id, randomUUID()],
          ),
        )
      ).code,
    ).toBe('42501');
    await rpc(
      'independentAdmin',
      `select public.committee_review_decide(
        $1, $2, true, 'Independent administrator approved the affected handover', $3
      ) as result`,
      [societyId, setting.review_id, randomUUID()],
    );
    const settings = await rpc<{
      require_independent_review: boolean;
      pending_reviews: unknown[];
    }>('committee', 'select public.committee_settings_get($1) as result', [
      societyId,
    ]);
    expect(settings.require_independent_review).toBe(true);
    expect(settings.pending_reviews).toEqual([]);

    let transfer = await rpc<Transfer>(
      'admin',
      'select public.committee_transfer_get($1, $2) as result',
      [societyId, transferId],
    );
    for (const section of transfer.sections.filter(
      (item) => item.responsible_membership_id === null,
    )) {
      await rpc(
        'admin',
        `select public.committee_transfer_section_save(
          $1, $2, $3, $4::jsonb, $5, $6
        ) as result`,
        [
          societyId,
          section.id,
          memberships.admin,
          JSON.stringify({ responsibility: section.section_key }),
          section.version,
          randomUUID(),
        ],
      );
    }
    transfer = await rpc<Transfer>(
      'admin',
      'select public.committee_transfer_get($1, $2) as result',
      [societyId, transferId],
    );
    await rpc(
      'admin',
      `select public.committee_transfer_inventory_prepare(
        $1, $2, $3, $4
      ) as result`,
      [societyId, transferId, transfer.version, randomUUID()],
    );
    transfer = await rpc<Transfer>(
      'admin',
      'select public.committee_transfer_get($1, $2) as result',
      [societyId, transferId],
    );
    await database.asSuperuser((client) =>
      client.query(
        `update public.memberships set roles = ARRAY['committee']::text[]
         where society_id = $1 and id = $2`,
        [societyId, memberships.otherAdmin],
      ),
    );
    expect(
      (
        await dbError(
          rpc(
            'admin',
            `select public.committee_transfer_circulate(
              $1, $2, $3, $4
            ) as result`,
            [societyId, transferId, transfer.version, randomUUID()],
          ),
        )
      ).code,
    ).toBe('42501');
    await database.asSuperuser((client) =>
      client.query(
        `update public.memberships set roles = ARRAY['admin']::text[]
         where society_id = $1 and id = $2`,
        [societyId, memberships.otherAdmin],
      ),
    );
    await rpc(
      'admin',
      `select public.committee_transfer_circulate($1, $2, $3, $4) as result`,
      [societyId, transferId, transfer.version, randomUUID()],
    );
    transfer = await rpc<Transfer>(
      'admin',
      'select public.committee_transfer_get($1, $2) as result',
      [societyId, transferId],
    );
    const finance = transfer.sections.find(
      (section) => section.section_key === 'finance',
    )!;
    const partyByRole = Object.fromEntries(
      transfer.parties.map((party) => [party.party_role, party]),
    );
    await rpc<string>(
      'admin',
      `select public.committee_transfer_reply(
        $1, $2, $3, $4, 'received', null, $5, $6, $7
      ) as result`,
      [
        societyId,
        transferId,
        finance.id,
        partyByRole.incoming!.id,
        finance.version,
        randomUUID(),
        randomUUID(),
      ],
    );
    const firstReply = await rpc<Transfer>(
      'admin',
      'select public.committee_transfer_get($1, $2) as result',
      [societyId, transferId],
    );
    expect(
      firstReply.sections.find((section) => section.id === finance.id),
    ).toMatchObject({ state: 'offered' });
    const outgoingReply = await rpc<string>(
      'otherAdmin',
      `select public.committee_transfer_reply(
        $1, $2, $3, $4, 'disputed',
        'One contract reference is incomplete', $5, $6, $7
      ) as result`,
      [
        societyId,
        transferId,
        finance.id,
        partyByRole.outgoing!.id,
        finance.version,
        randomUUID(),
        randomUUID(),
      ],
    );
    const replied = await rpc<Transfer>(
      'admin',
      'select public.committee_transfer_get($1, $2) as result',
      [societyId, transferId],
    );
    expect(
      replied.sections.find((section) => section.id === finance.id),
    ).toMatchObject({
      state: 'disputed',
    });
    for (const section of replied.sections.filter(
      (item) => item.id !== finance.id,
    )) {
      for (const [partyRole, partyUser] of [
        ['incoming', 'admin'],
        ['outgoing', 'otherAdmin'],
      ] as const) {
        await rpc(
          partyUser,
          `select public.committee_transfer_reply(
            $1, $2, $3, $4, 'received', null, $5, $6, $7
          ) as result`,
          [
            societyId,
            transferId,
            section.id,
            partyByRole[partyRole]!.id,
            section.version,
            randomUUID(),
            randomUUID(),
          ],
        );
      }
    }
    await rpc(
      'admin',
      `select public.committee_party_confirm_access(
        $1, $2, $3, $4
      ) as result`,
      [societyId, transferId, partyByRole.incoming!.id, randomUUID()],
    );
    const ready = await rpc<Transfer>(
      'admin',
      'select public.committee_transfer_get($1, $2) as result',
      [societyId, transferId],
    );
    expect(
      (
        await dbError(
          rpc(
            'admin',
            `select public.committee_transfer_complete(
              $1, $2, $3, $4
            ) as result`,
            [societyId, transferId, ready.version, randomUUID()],
          ),
        )
      ).code,
    ).toBe('22023');
    const gapId = await rpc<string>(
      'admin',
      `select public.committee_transfer_gap_open(
        $1, $2, $3, $4, $5,
        'Collect the missing signed contract reference', '2026-10-07',
        $6, $7
      ) as result`,
      [
        societyId,
        transferId,
        finance.id,
        outgoingReply,
        memberships.admin,
        randomUUID(),
        randomUUID(),
      ],
    );
    expect(gapId).toEqual(expect.any(String));
    const reassignmentClientId = randomUUID();
    const reassigned = await rpc<{
      gap_id: string;
      owner_membership_id: string;
      version: number;
    }>(
      'admin',
      `select public.committee_gap_reassign(
        $1, $2, $3,
        'Custody owner changed by the documented appointment.',
        1, $4, $5
      ) as result`,
      [
        societyId,
        gapId,
        memberships.otherAdmin,
        reassignmentClientId,
        randomUUID(),
      ],
    );
    expect(reassigned).toEqual({
      gap_id: gapId,
      owner_membership_id: memberships.otherAdmin,
      version: 2,
    });
    expect(
      await rpc<{
        gap_id: string;
        owner_membership_id: string;
        version: number;
      }>(
        'admin',
        `select public.committee_gap_reassign(
          $1, $2, $3,
          'Custody owner changed by the documented appointment.',
          1, $4, $5
        ) as result`,
        [
          societyId,
          gapId,
          memberships.otherAdmin,
          reassignmentClientId,
          randomUUID(),
        ],
      ),
    ).toEqual(reassigned);
    expect(
      (
        await dbError(
          rpc(
            'admin',
            `select public.committee_gap_reassign(
              $1, $2, $3, 'A changed retry payload.', 1, $4, $5
            ) as result`,
            [
              societyId,
              gapId,
              memberships.admin,
              reassignmentClientId,
              randomUUID(),
            ],
          ),
        )
      ).code,
    ).toBe('23505');
    expect(
      await rpc<{
        gap_id: string;
        owner_membership_id: string;
        version: number;
      }>(
        'otherAdmin',
        `select public.committee_gap_reassign(
          $1, $2, $3,
          'The other actor uses the same client identifier independently.',
          2, $4, $5
        ) as result`,
        [
          societyId,
          gapId,
          memberships.admin,
          reassignmentClientId,
          randomUUID(),
        ],
      ),
    ).toEqual({
      gap_id: gapId,
      owner_membership_id: memberships.admin,
      version: 3,
    });
    expect(
      (
        await dbError(
          rpc(
            'admin',
            `select public.committee_gap_reassign(
              $1, $2, $3,
              'A direct caller must still carry a request identity.',
              3, $4, $5
            ) as result`,
            [
              societyId,
              gapId,
              memberships.independentAdmin,
              null,
              randomUUID(),
            ],
          ),
        )
      ).code,
    ).toBe('22023');
    const completed = await rpc<{
      status: string;
      version: number;
      open_gaps: number;
    }>(
      'admin',
      `select public.committee_transfer_complete(
        $1, $2, $3, $4
      ) as result`,
      [societyId, transferId, ready.version, randomUUID()],
    );
    expect(completed).toMatchObject({
      status: 'transferred_with_exceptions',
      open_gaps: 1,
    });
    const firstReceipt = await rpc<string>(
      'admin',
      `select public.committee_transfer_receipt_issue(
        $1, $2, $3, $4, $5
      ) as result`,
      [societyId, transferId, completed.version, randomUUID(), randomUUID()],
    );
    const resolution = await rpc<{ status: string; review_id: string }>(
      'admin',
      `select public.committee_gap_resolve(
        $1, $2, 'recovered',
        'Recovered the missing signed contract reference',
        3, $3, $4
      ) as result`,
      [societyId, gapId, randomUUID(), randomUUID()],
    );
    expect(resolution.status).toBe('review_required');
    await rpc(
      'independentAdmin',
      `select public.committee_review_decide(
        $1, $2, true, 'Recovered evidence independently verified', $3
      ) as result`,
      [societyId, resolution.review_id, randomUUID()],
    );
    const resolved = await rpc<Transfer>(
      'admin',
      'select public.committee_transfer_get($1, $2) as result',
      [societyId, transferId],
    );
    const secondReceipt = await rpc<string>(
      'admin',
      `select public.committee_transfer_receipt_issue(
        $1, $2, $3, $4, $5
      ) as result`,
      [societyId, transferId, resolved.version, randomUUID(), randomUUID()],
    );
    const receipts = await database.asSuperuser((client) =>
      client.query<{
        id: string;
        transfer_status: string;
        supersedes_receipt_id: string | null;
        receipt_number: string;
      }>(
        `select id, transfer_status, supersedes_receipt_id, receipt_number
         from public.committee_transfer_receipts
         where transfer_id = $1
         order by issued_at, id`,
        [transferId],
      ),
    );
    expect(receipts.rows).toHaveLength(2);
    expect(receipts.rows[0]!.transfer_status).toBe(
      'transferred_with_exceptions',
    );
    expect(receipts.rows[1]).toMatchObject({
      id: secondReceipt,
      transfer_status: 'resolved',
      supersedes_receipt_id: firstReceipt,
    });
  });

  it('creates one quarterly custody check and independently reviews the finding', async () => {
    const runDaily = (client: Client) =>
      client
        .query<{ result: { custody_checks_created: number; notices: number } }>(
          `select public.committee_daily_followups($1, '2026-10-08'::date) as result`,
          [societyId],
        )
        .then((result) => result.rows[0]!.result);
    const first = await database.asRole('service_role', {}, runDaily, {
      commit: true,
    });
    expect(first.custody_checks_created).toBeGreaterThan(0);
    expect(first.notices).toBeGreaterThan(0);
    const second = await database.asRole('service_role', {}, runDaily, {
      commit: true,
    });
    expect(second.custody_checks_created).toBe(0);

    const check = await database.asSuperuser((client) =>
      client
        .query<{ id: string; version: number }>(
          `select check_row.id, check_row.version
           from public.committee_custody_checks as check_row
           join public.committee_appointments as appointment
             on appointment.society_id = check_row.society_id
            and appointment.id = check_row.appointment_id
           where check_row.society_id = $1
             and appointment.holder_membership_id = $2
             and check_row.period_key = '2026-Q4'
           limit 1`,
          [societyId, memberships.admin],
        )
        .then((result) => result.rows[0]!),
    );
    const recorded = await rpc<{
      status: string;
      review_id: string;
    }>(
      'admin',
      `select public.committee_custody_record(
        $1, $2, 'checked',
        'All keys, devices and documented account custody were verified',
        $3, $4, $5
      ) as result`,
      [societyId, check.id, check.version, randomUUID(), randomUUID()],
    );
    expect(recorded.status).toBe('review_required');
    await rpc(
      'independentAdmin',
      `select public.committee_review_decide(
        $1, $2, true, 'Custody finding independently verified', $3
      ) as result`,
      [societyId, recorded.review_id, randomUUID()],
    );
    const final = await database.asSuperuser((client) =>
      client.query<{ status: string; version: number; finding: string }>(
        `select status, version, finding
         from public.committee_custody_checks
         where id = $1`,
        [check.id],
      ),
    );
    expect(final.rows[0]).toMatchObject({
      status: 'checked',
      version: 3,
    });
    expect(final.rows[0]!.finding).toContain('documented account custody');
  });

  it('prepares, independently releases and revokes bounded private evidence', async () => {
    const releaseSource = await database.asSuperuser((client) =>
      client
        .query<{
          transfer_id: string;
          receipt_id: string;
          recipient_party_id: string;
        }>(
          `select receipt.transfer_id, receipt.id as receipt_id,
             party.id as recipient_party_id
           from public.committee_transfer_receipts as receipt
           join public.committee_transfer_parties as party
             on party.society_id = receipt.society_id
            and party.transfer_id = receipt.transfer_id
            and party.party_role = 'incoming'
           where receipt.society_id = $1
           order by receipt.issued_at desc
           limit 1`,
          [societyId],
        )
        .then((result) => result.rows[0]!),
    );
    const oversized = Array.from({ length: 24 }, () => randomUUID());
    expect(
      (
        await dbError(
          rpc(
            'admin',
            `select public.committee_release_prepare(
              $1, $2, $3, $4, $5::uuid[], true, true, $6, $7
            ) as result`,
            [
              societyId,
              releaseSource.transfer_id,
              releaseSource.receipt_id,
              releaseSource.recipient_party_id,
              oversized,
              randomUUID(),
              randomUUID(),
            ],
          ),
        )
      ).code,
    ).toBe('22023');
    const prepared = await rpc<{
      id: string;
      status: string;
      version: number;
      selected_files: number;
    }>(
      'admin',
      `select public.committee_release_prepare(
        $1, $2, $3, $4, '{}'::uuid[], true, true, $5, $6
      ) as result`,
      [
        societyId,
        releaseSource.transfer_id,
        releaseSource.receipt_id,
        releaseSource.recipient_party_id,
        randomUUID(),
        randomUUID(),
      ],
    );
    expect(prepared).toMatchObject({
      status: 'preview',
      selected_files: 2,
    });
    const started = await rpc<{
      status: string;
      review_id: string;
    }>(
      'admin',
      `select public.committee_release_start(
        $1, $2, 'Release the verified handover receipt and index',
        $3, $4, $5
      ) as result`,
      [societyId, prepared.id, prepared.version, randomUUID(), randomUUID()],
    );
    expect(started.status).toBe('review_required');
    await rpc(
      'independentAdmin',
      `select public.committee_review_decide(
        $1, $2, true, 'Receipt and index independently checked', $3
      ) as result`,
      [societyId, started.review_id, randomUUID()],
    );
    const receiptItem = await database.asSuperuser((client) =>
      client
        .query<{ id: string; version: number }>(
          `select item.id, release.version
           from public.committee_release_items as item
           join public.committee_releases as release
             on release.society_id = item.society_id
            and release.id = item.release_id
           where item.release_id = $1 and item.item_kind = 'receipt_pdf'`,
          [prepared.id],
        )
        .then((result) => result.rows[0]!),
    );
    const issued = await rpc<{ item_kind: string; receipt_id: string }>(
      'admin',
      `select public.committee_release_item_get(
        $1, $2, $3, $4
      ) as result`,
      [societyId, prepared.id, receiptItem.id, randomUUID()],
    );
    expect(issued.item_kind).toBe('receipt_pdf');
    await rpc(
      'admin',
      `select public.committee_release_revoke(
        $1, $2, $3,
        'Incoming officer requested a fresh release after a correction',
        $4
      ) as result`,
      [societyId, prepared.id, receiptItem.version, randomUUID()],
    );
    expect(
      (
        await dbError(
          rpc(
            'admin',
            `select public.committee_release_item_get(
              $1, $2, $3, $4
            ) as result`,
            [societyId, prepared.id, receiptItem.id, randomUUID()],
          ),
        )
      ).code,
    ).toBe('P0002');
  });
});
