// Verify masked flats, private cases, vehicle settings and protection carry-on.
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
  'committee',
  'resident',
  'other',
  'guard',
  'foreign',
] as const;
type Actor = (typeof ACTORS)[number];

describe.skipIf(!hasDatabase)('directory privacy database contracts', () => {
  let database: TestDatabase;
  const users = new Map<Actor, string>();
  const memberships = new Map<Actor, string>();
  let society = '';
  let foreignSociety = '';
  let localToday = '';
  let unitA = '';
  let unitB = '';
  let unitC = '';
  let occupant = '';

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
        const id = await newAuthUser(
          client,
          `directory-privacy-${actor}@example.test`,
        );
        users.set(actor, id);
        await client.query(
          `insert into public.profiles(id,email,full_name,phone)
           values($1,$2,$3,$4)`,
          [id, `${actor}@example.test`, `Directory ${actor}`, '+919876543210'],
        );
      }
      society = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Privacy Directory A',$1) returning id`,
          [user('admin')],
        )
      ).rows[0]!.id;
      foreignSociety = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Privacy Directory B',$1) returning id`,
          [user('foreign')],
        )
      ).rows[0]!.id;
      for (const actor of ACTORS) {
        memberships.set(
          actor,
          (
            await client.query<{ id: string }>(
              `insert into public.memberships(society_id,user_id,roles,status)
               values($1,$2,array[$3]::text[],'active') returning id`,
              [
                actor === 'foreign' ? foreignSociety : society,
                user(actor),
                actor === 'admin' || actor === 'foreign'
                  ? 'admin'
                  : actor === 'committee'
                    ? 'committee'
                    : actor === 'guard'
                      ? 'guard'
                      : 'resident',
              ],
            )
          ).rows[0]!.id,
        );
      }
      await client.query(
        `insert into public.guard_roster(
           society_id,name,membership_id,active,created_by
         ) values($1,'Directory guard',$2,true,$3)`,
        [society, memberships.get('guard'), user('admin')],
      );
      [unitA, unitB, unitC] = (
        await client.query<{ id: string }>(
          `insert into public.units(society_id,number,created_by)
           values($1,'A-101',$2),($1,'B-202',$2),($1,'C-303',$2)
           returning id`,
          [society, user('admin')],
        )
      ).rows.map(({ id }) => id);
      localToday = (
        await client.query<{ value: string }>(
          'select private.preservation_today($1)::text as value',
          [society],
        )
      ).rows[0]!.value;
      occupant = (
        await client.query<{ id: string }>(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,is_primary,status,
             created_by
           ) values($1,$2,$3,'owner',true,'active',$4) returning id`,
          [society, unitA, memberships.get('resident'), user('admin')],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.unit_occupants(
           society_id,unit_id,membership_id,relationship,status,created_by
         ) values($1,$2,$3,'tenant','active',$4)`,
        [society, unitB, memberships.get('other'), user('admin')],
      );
      await client.query(
        `insert into public.module_configs(society_id,module_key,enabled,settings)
         values($1,'core',true,'{}'),($1,'directory',true,'{}')`,
        [society],
      );
      await client.query(
        `update public.memberships
         set adult_declared_at=now(),adult_declaration_version=1
         where id=$1`,
        [memberships.get('resident')],
      );
      await client.query(
        `insert into public.directory_vehicles(
             society_id,unit_id,membership_id,vehicle_type,registration_number,
             verified_at,verified_by,created_by,client_request_id
           ) values($1,$2,$3,'car','MH12DP1234',now(),$4,$4,$5)`,
        [
          society,
          unitA,
          memberships.get('resident'),
          user('admin'),
          crypto.randomUUID(),
        ],
      );
    });
    await call('admin', 'owner_residence_decide', [
      society,
      occupant,
      'resident',
      localToday,
      null,
      0,
      crypto.randomUUID(),
    ]);
  });

  afterAll(async () => database?.drop());

  it('masks protected people and hidden identifiers before search and count', async () => {
    const protection = (await call('resident', 'directory_protection_request', [
      society,
      unitA,
      'identity',
      'identity',
      null,
      'privacy',
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(protection).toBeTruthy();
    const page = (await call('resident', 'directory_flat_list', [
      society,
      'Directory resident',
      25,
      0,
    ])) as { total: number; items: unknown[] };
    expect(page.items).toEqual([]);
    const masked = (await call('resident', 'directory_flat_list', [
      society,
      null,
      25,
      0,
    ])) as {
      items: {
        unit_id: string;
        people: {
          membershipId: string | null;
          name: string | null;
          relationship: string;
        }[];
      }[];
    };
    expect(
      masked.items.find(({ unit_id }) => unit_id === unitA)?.people[0],
    ).toMatchObject({
      membershipId: null,
      name: '***',
      relationship: '***',
    });
    expect(
      masked.items.find(({ unit_id }) => unit_id === unitB)?.people,
    ).toEqual([]);
    expect(
      (
        await dbError(
          call('foreign', 'directory_flat_list', [society, null, 25, 0]),
        )
      ).code,
    ).toBe('42501');
  });

  it('previews one linked flat and restores only fresh selected fields', async () => {
    const relationship = (await call(
      'resident',
      'directory_protection_request',
      [
        society,
        unitA,
        'relationship',
        'relationship',
        null,
        'privacy',
        crypto.randomUUID(),
        crypto.randomUUID(),
      ],
    )) as string;
    await database.asSuperuser((client) =>
      client.query(
        `update public.directory_protections
           set review_on=$2
           where id=$1`,
        [relationship, localToday],
      ),
    );
    const preview = (await call('resident', 'directory_visibility_preview', [
      society,
      unitA,
    ])) as {
      contacts: string;
      fingerprint: string;
      occupancyStale: boolean;
      protections: {
        id: string;
        scopeKind: string;
        canRestore: boolean;
      }[];
      flat: { people: { name: string | null }[] };
      vehicles: { registrationNumber: string }[];
    };
    expect(preview).toMatchObject({
      contacts: 'Not shared',
      occupancyStale: false,
    });
    expect(preview.flat.people).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: '***' })]),
    );
    expect(preview.vehicles).toEqual([]);
    expect(
      preview.protections.find(({ id }) => id === relationship),
    ).toMatchObject({ scopeKind: 'relationship', canRestore: true });
    expect(
      (
        await dbError(
          call('resident', 'directory_visibility_restore', [
            society,
            unitA,
            [relationship],
            '0123456789abcdef0123456789abcdef',
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('40001');
    const restoreRequest = crypto.randomUUID();
    await call('resident', 'directory_visibility_restore', [
      society,
      unitA,
      [relationship],
      preview.fingerprint,
      restoreRequest,
      crypto.randomUUID(),
    ]);
    await call('resident', 'directory_visibility_restore', [
      society,
      unitA,
      [relationship],
      preview.fingerprint,
      restoreRequest,
      crypto.randomUUID(),
    ]);
    const states = (await call('resident', 'directory_protections_own_get', [
      society,
    ])) as { id: string; status: string }[];
    expect(states.find(({ id }) => id === relationship)?.status).toBe(
      'removed',
    );
    expect(
      states.some(
        ({ id, status }) => id !== relationship && status === 'protected',
      ),
    ).toBe(true);
    expect(
      (
        await dbError(
          call('resident', 'directory_set_visibility', [
            society,
            true,
            true,
            true,
          ]),
        )
      ).code,
    ).toBe('22023');
  });

  it('keeps a refusal notice objectionable and carries protection on a move', async () => {
    const protectionRows = (await call(
      'resident',
      'directory_protections_own_get',
      [society],
    )) as {
      id: string;
      caseId: string;
      status: string;
      version: number;
    }[];
    const protection = protectionRows.find(
      ({ status }) => status === 'protected',
    )!;
    await call('admin', 'privacy_case_decide', [
      society,
      protection.caseId,
      'refused',
      'The original Directory identity remains eligible.',
      1,
      crypto.randomUUID(),
    ]);
    const pending = (await call('resident', 'directory_protections_own_get', [
      society,
    ])) as { id: string; status: string; version: number }[];
    expect(pending.find(({ id }) => id === protection.id)).toMatchObject({
      status: 'removal_pending',
    });
    const objection = (await call(
      'resident',
      'directory_protection_objection_open',
      [
        society,
        protection.id,
        'There is an active safety concern that needs another private review.',
        crypto.randomUUID(),
        crypto.randomUUID(),
      ],
    )) as string;
    const objectionCase = (
      await database.asSuperuser((client) =>
        client.query<{ case_id: string }>(
          `select case_id
             from public.directory_protection_objections
             where id=$1`,
          [objection],
        ),
      )
    ).rows[0]?.case_id;
    expect(objectionCase).toBeTruthy();
    await call('admin', 'privacy_case_decide', [
      society,
      objectionCase,
      'approved',
      'The objection upholds the scoped protection.',
      1,
      crypto.randomUUID(),
    ]);
    await database.asSuperuser(async (client) => {
      await client.query(
        `update public.unit_occupants
         set status='ended',ended_at=greatest(current_date,started_at)
         where id=$1`,
        [occupant],
      );
      await client.query(
        `insert into public.unit_occupants(
           society_id,unit_id,membership_id,relationship,is_primary,
           status,created_by
         ) values($1,$2,$3,'owner',true,'active',$4)`,
        [society, unitC, memberships.get('resident'), user('admin')],
      );
    });
    const moved = (await call('resident', 'directory_protections_own_get', [
      society,
    ])) as { id: string; unitId: string; version: number }[];
    expect(moved).toEqual(
      expect.arrayContaining([expect.objectContaining({ unitId: unitC })]),
    );
    const movedProtection = moved.find(({ unitId }) => unitId === unitC)!;
    await database.asSuperuser((client) =>
      client.query(
        `update public.directory_protections
         set review_on=current_date + 20
         where id=$1`,
        [movedProtection.id],
      ),
    );
    await call('resident', 'directory_protection_renew', [
      society,
      movedProtection.id,
      movedProtection.version,
      crypto.randomUUID(),
    ]);
  });

  it('retains guard exact lookup and permits only admin contact access', async () => {
    const lookupRegistration = 'MH12DP5678';
    await database.asSuperuser((client) =>
      client.query(
        `insert into public.directory_vehicles(
           society_id,unit_id,membership_id,vehicle_type,registration_number,
           verified_at,verified_by,created_by,client_request_id
         ) values($1,$2,$3,'car',$4,now(),$5,$5,$6)`,
        [
          society,
          unitB,
          memberships.get('other'),
          lookupRegistration,
          user('admin'),
          crypto.randomUUID(),
        ],
      ),
    );
    await call('admin', 'directory_vehicle_setting_set', [
      society,
      false,
      0,
      crypto.randomUUID(),
    ]);
    expect(
      (await call('resident', 'directory_vehicle_list', [society, 25, 0])) as {
        total: number;
      },
    ).toMatchObject({ total: 0 });
    expect(
      await database.asRole(
        'authenticated',
        { sub: user('guard') },
        (client) =>
          client
            .query(
              `select * from public.directory_guard_vehicle_lookup(
                 $1,'MH 12-DP 5678'
               )`,
              [society],
            )
            .then(({ rows }) => rows),
        { commit: true },
      ),
    ).toEqual([{ vehicle_type: 'car', unit_number: 'B-202' }]);
    expect(
      (
        await dbError(
          call('other', 'directory_emergency_contacts_list', [
            society,
            unitA,
            25,
            0,
          ]),
        )
      ).code,
    ).toBe('42501');
  });

  it('assigns overdue reviews, survives reviewer loss and retains a 21-day unanswered nomination safely', async () => {
    const current = (await call('resident', 'directory_protections_own_get', [
      society,
    ])) as { id: string; unitId: string; status: string }[];
    const protection = current.find(
      ({ unitId, status }) => unitId === unitC && status === 'protected',
    )!;
    await database.asSuperuser((client) =>
      client.query(
        `update public.directory_protections
         set review_on=$2
         where id=$1`,
        [protection.id, localToday],
      ),
    );
    const run = async (periodKey: string) =>
      database.asRole(
        'service_role',
        null,
        (client) =>
          client
            .query<{ value: Record<string, number> }>(
              `select public.directory_followups_run(
                 $1,$2,$3
               ) as value`,
              [society, periodKey, crypto.randomUUID()],
            )
            .then(({ rows }) => rows[0]!.value),
        { commit: true },
      );
    const firstRun = await run(localToday);
    expect(firstRun.assignments).toBe(1);
    const review = await database.asSuperuser(async (client) => {
      return (
        await client.query<{
          id: string;
          status: string;
          requester_id: string;
        }>(
          `select privacy_case.id,privacy_case.status,privacy_case.requester_id
           from public.directory_protections as protection
           join public.privacy_cases as privacy_case
             on privacy_case.society_id=protection.society_id
            and privacy_case.id=protection.review_case_id
           where protection.id=$1`,
          [protection.id],
        )
      ).rows[0]!;
    });
    const committeeWorkspace = (await call('committee', 'privacy_cases_get', [
      society,
    ])) as { cases: { id: string }[]; nominations: unknown[] };
    expect(committeeWorkspace.cases.some(({ id }) => id === review.id)).toBe(
      false,
    );
    await database.asSuperuser((client) =>
      client.query(
        `update public.memberships set status='deactivated'
         where id=$1`,
        [memberships.get('admin')],
      ),
    );
    expect((await run(localToday)).assignments).toBe(1);
    const nominationId = (await call('resident', 'privacy_case_nominate', [
      society,
      review.id,
      memberships.get('committee'),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    const invitedWorkspace = (await call('committee', 'privacy_cases_get', [
      society,
    ])) as {
      cases: { id: string }[];
      nominations: { id: string }[];
    };
    expect(invitedWorkspace.cases.some(({ id }) => id === review.id)).toBe(
      false,
    );
    expect(
      invitedWorkspace.nominations.some(({ id }) => id === nominationId),
    ).toBe(true);
    await call('committee', 'privacy_case_nomination_respond', [
      society,
      nominationId,
      false,
      1,
      crypto.randomUUID(),
    ]);
    const relationshipCaseProtection = (await call(
      'resident',
      'directory_protection_request',
      [
        society,
        unitC,
        'relationship',
        'relationship',
        null,
        'safety',
        crypto.randomUUID(),
        crypto.randomUUID(),
      ],
    )) as string;
    const relationshipCase = (await call(
      'resident',
      'directory_protections_own_get',
      [society],
    )) as { id: string; caseId: string }[];
    const relationshipCaseId = relationshipCase.find(
      ({ id }) => id === relationshipCaseProtection,
    )!.caseId;
    const acceptedNomination = (await call(
      'resident',
      'privacy_case_nominate',
      [
        society,
        relationshipCaseId,
        memberships.get('committee'),
        crypto.randomUUID(),
        crypto.randomUUID(),
      ],
    )) as string;
    await call('committee', 'privacy_case_nomination_respond', [
      society,
      acceptedNomination,
      true,
      1,
      crypto.randomUUID(),
    ]);
    await call('committee', 'privacy_case_decide', [
      society,
      relationshipCaseId,
      'partially_approved',
      'Keep the relationship masked and recheck the evidence in 90 days.',
      3,
      crypto.randomUUID(),
    ]);
    const relationshipState = await database.asSuperuser((client) =>
      client.query<{ review_on: string; status: string }>(
        `select review_on::text,status
         from public.directory_protections
         where id=$1`,
        [relationshipCaseProtection],
      ),
    );
    expect(relationshipState.rows[0]).toMatchObject({
      status: 'protected',
      review_on: futureWithDays(localToday, 90),
    });
    const future = new Date(`${localToday}T00:00:00Z`);
    future.setUTCDate(future.getUTCDate() + 21);
    const expiryDay = future.toISOString().slice(0, 10);
    expect((await run(expiryDay)).assignments).toBe(0);
    expect(
      (
        await database.asSuperuser((client) =>
          client.query<{ review_on: string; status: string }>(
            `select review_on::text,status
             from public.directory_protections
             where id=$1`,
            [protection.id],
          ),
        )
      ).rows[0],
    ).toMatchObject({
      status: 'protected',
      review_on: futureWithDays(localToday, 90),
    });
  });
});

function futureWithDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
