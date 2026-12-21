// Verify atomic gate facts, household sharing, correction and report boundaries.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

const ACTORS = [
  'admin',
  'owner',
  'family',
  'other',
  'guard',
  'foreign',
] as const;
type Actor = (typeof ACTORS)[number];

describe.skipIf(!hasDatabase)('gate activity database contracts', () => {
  let database: TestDatabase;
  const users = new Map<Actor, string>();
  const memberships = new Map<Actor, string>();
  let society = '';
  let foreignSociety = '';
  let unit = '';
  let ownerLink = '';
  let guardId = '';
  let visitorId = '';
  let rentalUnit = '';
  let rentalOwner = '';

  const user = (actor: Actor) => users.get(actor)!;
  const call = async (actor: Actor, name: string, args: unknown[]) => {
    const result = await database.asRole(
      'authenticated',
      { sub: user(actor) },
      (client) =>
        client.query<{ value: unknown }>(
          `select public.${name}(${args
            .map((_, index) => `$${index + 1}`)
            .join(',')}) as value`,
          args,
        ),
      { commit: true },
    );
    return result.rows[0]?.value;
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      for (const actor of ACTORS) {
        const id = await newAuthUser(client, `gate-${actor}@example.test`);
        users.set(actor, id);
        await client.query(
          `insert into public.profiles(id,email,full_name)
           values($1,$2,$3)`,
          [id, `gate-${actor}@example.test`, actor],
        );
      }
      society = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Gate A',$1) returning id`,
          [user('admin')],
        )
      ).rows[0]!.id;
      foreignSociety = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Gate B',$1) returning id`,
          [user('foreign')],
        )
      ).rows[0]!.id;
      for (const actor of ACTORS) {
        const role =
          actor === 'admin' || actor === 'foreign'
            ? 'admin'
            : actor === 'guard'
              ? 'guard'
              : 'resident';
        memberships.set(
          actor,
          (
            await client.query<{ id: string }>(
              `insert into public.memberships(society_id,user_id,roles,status)
               values($1,$2,array[$3]::text[],'active') returning id`,
              [
                actor === 'foreign' ? foreignSociety : society,
                user(actor),
                role,
              ],
            )
          ).rows[0]!.id,
        );
      }
      unit = (
        await client.query<{ id: string }>(
          `insert into public.units(society_id,number,created_by)
           values($1,'A-101',$2) returning id`,
          [society, user('admin')],
        )
      ).rows[0]!.id;
      ownerLink = (
        await client.query<{ id: string }>(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,is_primary,status,
             started_at,created_by
           ) values($1,$2,$3,'owner',true,'active',current_date - 2,$4)
           returning id`,
          [society, unit, memberships.get('owner'), user('admin')],
        )
      ).rows[0]!.id;
      rentalUnit = (
        await client.query<{ id: string }>(
          `insert into public.units(society_id,number,created_by)
           values($1,'B-202',$2) returning id`,
          [society, user('admin')],
        )
      ).rows[0]!.id;
      rentalOwner = (
        await client.query<{ id: string }>(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,is_primary,status,
             started_at,created_by
             ) values($1,$2,$3,'owner',false,'active',current_date-2,$4)
           returning id`,
          [society, rentalUnit, memberships.get('owner'), user('admin')],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.unit_occupants(
           society_id,unit_id,membership_id,relationship,is_primary,status,
           started_at,created_by
         ) values($1,$2,$3,'tenant',true,'active',current_date,$4)`,
        [society, rentalUnit, memberships.get('other'), user('admin')],
      );
      await client.query(
        `insert into public.unit_occupants(
           society_id,unit_id,membership_id,relationship,status,started_at,created_by
         ) values($1,$2,$3,'family','active',current_date,$4)`,
        [society, rentalUnit, memberships.get('family'), user('admin')],
      );
      await client.query(
        `insert into public.unit_occupants(
           society_id,unit_id,membership_id,relationship,status,started_at,created_by
         ) values($1,$2,$3,'family','active',current_date,$4)`,
        [society, unit, memberships.get('family'), user('admin')],
      );
      guardId = (
        await client.query<{ id: string }>(
          `insert into public.guard_roster(
             society_id,name,membership_id,active,created_by
           ) values($1,'Gate guard',$2,true,$3) returning id`,
          [society, memberships.get('guard'), user('admin')],
        )
      ).rows[0]!.id;
      const staffId = (
        await client.query<{ id: string }>(
          `insert into public.staff_members(
             society_id,staff_type,full_name,phone,job_role,created_by
           ) values($1,'society','Synthetic cleaner','+910000000001','Cleaner',$2)
           returning id`,
          [society, user('admin')],
        )
      ).rows[0]!.id;
      const staffVisit = new Date(Date.now() - 12 * 60 * 60 * 1000);
      await client.query(
        `insert into public.staff_attendance(
           society_id,staff_id,unit_id,checked_in_at,checked_in_by,
           check_in_guard_id,checked_out_at,checked_out_by,check_out_guard_id
         ) values($1,$2,$3,$4::timestamptz,$5,$6,
                  $4::timestamptz + interval '2 hours',$5,$6)`,
        [society, staffId, unit, staffVisit, user('guard'), guardId],
      );
      const delivery = new Date(Date.now() - 6 * 60 * 60 * 1000);
      const deliveryId = (
        await client.query<{ id: string }>(
          `insert into public.delivery_entries(
             society_id,created_at,created_by,unit_id,company,delivery_type,
             client_request_id,respond_by,handled_by_guard_id
           ) values(
             $1,$2,$3,$4,'Synthetic courier','parcel',$5,
             $2::timestamptz + interval '5 minutes',$6
           ) returning id`,
          [
            society,
            delivery,
            user('guard'),
            unit,
            crypto.randomUUID(),
            guardId,
          ],
        )
      ).rows[0]!.id;
      await client.query(
        `update public.delivery_entries
         set status='left_at_gate',decision_source='resident',decided_by=$3,
             decided_at=$4::timestamptz,received_at=$4::timestamptz,
             updated_by=$3
         where id=$1 and society_id=$2`,
        [deliveryId, society, user('owner'), delivery],
      );
    });
    await call('admin', 'owner_residence_decide', [
      society,
      ownerLink,
      'resident',
      new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
      'Dated owner residence evidence.',
      0,
      crypto.randomUUID(),
    ]);
    await call('admin', 'owner_residence_decide', [
      society,
      rentalOwner,
      'off_site',
      new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
      'Dated off-site owner evidence.',
      0,
      crypto.randomUUID(),
    ]);
    for (const actor of ['owner', 'family', 'other'] as const) {
      await call(actor, 'membership_adult_declaration_set', [
        society,
        true,
        0,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]);
    }
    visitorId = await database.asSuperuser(async (client) => {
      const happened = new Date(Date.now() - 36 * 60 * 60 * 1000);
      const row = (
        await client.query<{ id: string }>(
          `insert into public.visitor_entries(
             society_id,created_at,created_by,unit_id,visitor_name,purpose,
             people_count,source,status,respond_by,handled_by_guard_id,
             client_request_id
           ) values(
             $1,$2::timestamptz,$3,$4,'Synthetic visitor','guest',1,'walk_in','pending',
             $2::timestamptz + interval '5 minutes',$5,$6
           ) returning id`,
          [
            society,
            happened,
            user('guard'),
            unit,
            guardId,
            crypto.randomUUID(),
          ],
        )
      ).rows[0]!.id;
      await client.query(
        `update public.visitor_entries
         set status='approved',decided_by=$3,decided_at=$4::timestamptz,
             checked_in_at=$4::timestamptz,
             checked_out_at=$4::timestamptz + interval '1 hour',
             checked_out_by_guard_id=$5,updated_by=$3
         where id=$1 and society_id=$2`,
        [row, society, user('owner'), happened, guardId],
      );
      return row;
    });
  });

  afterAll(async () => database?.drop());

  it('records requests, decisions and physical visitor movement atomically', async () => {
    const rows = (await call('owner', 'gate_activity_list', [
      society,
      unit,
      new Date(Date.now() - 2 * 86400000).toISOString(),
      new Date().toISOString(),
      'visitor',
      100,
      0,
    ])) as { sourceId: string; factKind: string }[];
    expect(rows.map(({ factKind }) => factKind).sort()).toEqual([
      'decision',
      'entered',
      'exited',
      'request',
    ]);
    expect(rows.every(({ sourceId }) => sourceId === visitorId)).toBe(true);
    expect(
      (
        await dbError(
          call('other', 'gate_activity_list', [
            society,
            unit,
            new Date(Date.now() - 2 * 86400000).toISOString(),
            new Date().toISOString(),
            'visitor',
            100,
            0,
          ]),
        )
      ).code,
    ).toBe('42501');
    expect(
      (
        await dbError(
          call('foreign', 'gate_activity_list', [
            society,
            unit,
            new Date(Date.now() - 2 * 86400000).toISOString(),
            new Date().toISOString(),
            'visitor',
            100,
            0,
          ]),
        )
      ).code,
    ).toBe('42501');
  });

  it('captures delivery receipt and staff movement without inferred entry', async () => {
    const rows = (await call('owner', 'gate_activity_list', [
      society,
      unit,
      new Date(Date.now() - 2 * 86400000).toISOString(),
      new Date().toISOString(),
      null,
      100,
      0,
    ])) as { sourceKind: string; factKind: string }[];
    expect(
      rows
        .filter(({ sourceKind }) => sourceKind === 'delivery')
        .map(({ factKind }) => factKind)
        .sort(),
    ).toEqual(['decision', 'received', 'request']);
    expect(
      rows
        .filter(({ sourceKind }) => sourceKind === 'staff')
        .map(({ factKind }) => factKind)
        .sort(),
    ).toEqual(['entered', 'exited']);
  });

  it('limits family sharing to the declared adult range and revokes immediately', async () => {
    const before = (await call('family', 'gate_activity_list', [
      society,
      unit,
      new Date(Date.now() - 2 * 86400000).toISOString(),
      new Date().toISOString(),
      'visitor',
      100,
      0,
    ])) as unknown[];
    expect(before).toHaveLength(0);
    const share = (await call('owner', 'gate_activity_share_create', [
      society,
      unit,
      memberships.get('family'),
      new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
      new Date().toISOString().slice(0, 10),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(
      (await call('family', 'gate_activity_list', [
        society,
        unit,
        new Date(Date.now() - 2 * 86400000).toISOString(),
        new Date().toISOString(),
        'visitor',
        100,
        0,
      ])) as unknown[],
    ).toHaveLength(4);
    await call('family', 'gate_activity_share_revoke', [
      society,
      share,
      1,
      crypto.randomUUID(),
    ]);
    const secondShare = (await call('owner', 'gate_activity_share_create', [
      society,
      unit,
      memberships.get('family'),
      new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
      new Date().toISOString().slice(0, 10),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    await call('owner', 'membership_adult_declaration_set', [
      society,
      false,
      1,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    expect(
      (await call('family', 'gate_activity_share_list', [society])) as {
        id: string;
        status: string;
      }[],
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: secondShare, status: 'revoked' }),
      ]),
    );
    expect(
      (
        await dbError(
          call('family', 'gate_activity_share_revoke', [
            society,
            share,
            1,
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('40001');
  });

  it('requires primary-tenant delegation for off-site owner sharing', async () => {
    const adult = (await call('owner', 'membership_adult_declaration_get', [
      society,
    ])) as { version: number };
    await call('owner', 'membership_adult_declaration_set', [
      society,
      true,
      adult.version,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    const candidates = (await call(
      'other',
      'gate_activity_delegation_candidates_get',
      [society, rentalUnit],
    )) as { membershipId: string }[];
    expect(candidates.map(({ membershipId }) => membershipId)).toContain(
      memberships.get('owner'),
    );
    const delegationRequest = crypto.randomUUID();
    const delegation = (await call('other', 'gate_activity_delegation_save', [
      society,
      rentalUnit,
      memberships.get('owner'),
      true,
      0,
      delegationRequest,
      crypto.randomUUID(),
    ])) as string;
    const localToday = await database.asSuperuser((client) =>
      client.query<{ value: string }>(
        'select private.housekeeping_local_date($1)::text as value',
        [society],
      ),
    );
    const share = (await call('owner', 'gate_activity_share_create', [
      society,
      rentalUnit,
      memberships.get('family'),
      localToday.rows[0]!.value,
      localToday.rows[0]!.value,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(share).toBeTruthy();
    await call('other', 'gate_activity_delegation_save', [
      society,
      rentalUnit,
      memberships.get('owner'),
      false,
      1,
      crypto.randomUUID(),
      delegation.toString(),
    ]);
    expect(
      (
        (await call('family', 'gate_activity_share_list', [society])) as {
          id: string;
          status: string;
        }[]
      ).find(({ id }) => id === share)?.status,
    ).toBe('revoked');
  });

  it('keeps 101 tied facts stable across offset pages', async () => {
    const occurredAt = new Date().toISOString();
    await database.asSuperuser((client) =>
      client.query(
        `insert into public.gate_activity_events(
           society_id,unit_id,source_kind,source_id,fact_key,fact_kind,
           outcome,occurred_at
         )
         select $1,$2,'visitor',$3,'paging-' || value,'request',
           'pending',$4::timestamptz
         from generate_series(1,101) as value`,
        [society, rentalUnit, visitorId, occurredAt],
      ),
    );
    const read = async (offset: number) =>
      (await call('admin', 'gate_activity_list', [
        society,
        rentalUnit,
        new Date(Date.now() - 86400000).toISOString(),
        new Date(Date.now() + 60000).toISOString(),
        'visitor',
        100,
        offset,
      ])) as { id: string }[];
    const first = await read(0);
    const second = await read(100);
    expect(first).toHaveLength(100);
    expect(second).toHaveLength(1);
    expect(new Set([...first, ...second].map(({ id }) => id)).size).toBe(101);
  });

  it('appends corrections and enforces bounded audited reports', async () => {
    const event = (
      (await call('owner', 'gate_activity_list', [
        society,
        unit,
        new Date(Date.now() - 2 * 86400000).toISOString(),
        new Date().toISOString(),
        'visitor',
        1,
        0,
      ])) as { id: string }[]
    )[0]!;
    const correction = (await call('owner', 'gate_activity_correction_flag', [
      society,
      event.id,
      'The exit time needs independent review.',
      crypto.randomUUID(),
    ])) as string;
    await call('admin', 'gate_activity_correction_decide', [
      society,
      correction,
      true,
      'The recorded source and physical guard time agree.',
      1,
      crypto.randomUUID(),
    ]);
    expect(
      (
        await dbError(
          database.asSuperuser((client) =>
            client.query(
              'delete from public.gate_activity_corrections where id=$1',
              [correction],
            ),
          ),
        )
      ).code,
    ).toBe('42501');
    const to = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    const reportRequest = crypto.randomUUID();
    const report = await call('admin', 'gate_activity_report_rows', [
      society,
      'Investigate a reported gate fact.',
      from,
      to,
      null,
      reportRequest,
    ]);
    expect(report).toMatchObject({ rows: expect.any(Array) });
    expect(
      await call('admin', 'gate_activity_report_rows', [
        society,
        'Investigate a reported gate fact.',
        from,
        to,
        null,
        reportRequest,
      ]),
    ).toEqual(report);
    expect(
      (
        await dbError(
          call('admin', 'gate_activity_report_rows', [
            society,
            'Range is too wide.',
            '2025-01-01',
            to,
            null,
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('22023');
  });

  it('delivers an opted-in Monday link and prunes ordinary detail', async () => {
    expect(
      (
        await dbError(
          database.asSuperuser((client) =>
            client.query(
              'delete from public.gate_activity_events where society_id=$1',
              [society],
            ),
          ),
        )
      ).code,
    ).toBe('42501');
    await call('admin', 'gate_report_preference_save', [
      society,
      true,
      0,
      crypto.randomUUID(),
    ]);
    const sent = (
      await database.asRole(
        'service_role',
        {},
        (client) =>
          client.query<{ value: number }>(
            `select public.gate_weekly_summary_run($1,$2,$3) as value`,
            [society, '2026-12-21', crypto.randomUUID()],
          ),
        { commit: true },
      )
    ).rows[0]!.value;
    expect(sent).toBe(1);
    const retention = (
      await database.asRole(
        'service_role',
        {},
        (client) =>
          client.query<{ value: { removedEvents: number } }>(
            `select public.gate_activity_retention_run($1,$2) as value`,
            ['2028-01-01', crypto.randomUUID()],
          ),
        { commit: true },
      )
    ).rows[0]!.value;
    expect(retention.removedEvents).toBeGreaterThan(0);
  });
});
