// Verify finite Away schedules, linked visits and live gate policy.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

const ACTORS = ['admin', 'resident', 'neighbour', 'guard'] as const;
type Actor = (typeof ACTORS)[number];

describe.skipIf(!hasDatabase)('away schedule and gate contracts', () => {
  let database: TestDatabase;
  const users = new Map<Actor, string>();
  const memberships = new Map<Actor, string>();
  let society = '';
  let localToday = '';
  let unit = '';
  let ownerLink = '';
  let guardId = '';
  let staffId = '';
  let periodId = '';
  let scheduleId = '';
  let preapprovalId = '';
  let neighbourUnit = '';
  let neighbourLink = '';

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
        const id = await newAuthUser(client, `away-${actor}@example.test`);
        users.set(actor, id);
        await client.query(
          `insert into public.profiles(id,email,full_name)
           values($1,$2,$3)`,
          [id, `away-${actor}@example.test`, actor],
        );
      }
      society = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Away A',$1) returning id`,
          [user('admin')],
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
                society,
                user(actor),
                actor === 'admin'
                  ? 'admin'
                  : actor === 'guard'
                    ? 'guard'
                    : 'resident',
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
      neighbourUnit = (
        await client.query<{ id: string }>(
          `insert into public.units(society_id,number,created_by)
           values($1,'B-202',$2) returning id`,
          [society, user('admin')],
        )
      ).rows[0]!.id;
      ownerLink = (
        await client.query<{ id: string }>(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,is_primary,
             status,created_by
           ) values($1,$2,$3,'owner',true,'active',$4) returning id`,
          [society, unit, memberships.get('resident'), user('admin')],
        )
      ).rows[0]!.id;
      neighbourLink = (
        await client.query<{ id: string }>(
          `insert into public.unit_occupants(
           society_id,unit_id,membership_id,relationship,is_primary,
           status,created_by
         ) values($1,$2,$3,'owner',true,'active',$4) returning id`,
          [society, neighbourUnit, memberships.get('neighbour'), user('admin')],
        )
      ).rows[0]!.id;
      guardId = (
        await client.query<{ id: string }>(
          `insert into public.guard_roster(
             society_id,name,membership_id,active,created_by
           ) values($1,'Away guard',$2,true,$3) returning id`,
          [society, memberships.get('guard'), user('admin')],
        )
      ).rows[0]!.id;
      staffId = (
        await client.query<{ id: string }>(
          `insert into public.staff_members(
             society_id,staff_type,full_name,phone,job_role,created_by
           ) values($1,'domestic','Away helper','+910000000001','Helper',$2)
           returning id`,
          [society, user('admin')],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.staff_unit_links(
           society_id,staff_id,unit_id,status,created_by,decided_by,decided_at
         ) values($1,$2,$3,'active',$4,$4,now())`,
        [society, staffId, unit, user('admin')],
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
        `update public.memberships
         set adult_declared_at=now(),adult_declaration_version=1
         where id=$1`,
        [memberships.get('neighbour')],
      );
    });
    localToday = await database.asSuperuser(async (client) => {
      await client.query(
        `update public.unit_occupants
         set started_at=current_date
         where id=any($1::uuid[])`,
        [[ownerLink, neighbourLink]],
      );
      return (
        await client.query<{ value: string }>(
          'select current_date::text as value',
        )
      ).rows[0]!.value;
    });
    await call('admin', 'owner_residence_decide', [
      society,
      ownerLink,
      'resident',
      localToday,
      null,
      0,
      crypto.randomUUID(),
    ]);
    await call('admin', 'owner_residence_decide', [
      society,
      neighbourLink,
      'resident',
      localToday,
      null,
      0,
      crypto.randomUUID(),
    ]);
    await call('admin', 'away_settings_set', [
      society,
      true,
      0,
      crypto.randomUUID(),
    ]);
    const starts = new Date(Date.now() + 30 * 60000);
    const ends = new Date(Date.now() + 2 * 60 * 60000);
    scheduleId = (await call('resident', 'away_schedule_save', [
      society,
      unit,
      'once',
      JSON.stringify([
        { startsAt: starts.toISOString(), endsAt: ends.toISOString() },
      ]),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    periodId = (
      (await call('resident', 'away_schedules_get', [society, unit])) as {
        periods: { id: string }[];
      }[]
    )[0]!.periods[0]!.id;
    await database.asSuperuser((client) =>
      client.query(
        `update public.away_periods
         set starts_at=now()-interval '5 minutes',ends_at=now()+interval '2 hours',
             status='active'
         where id=$1`,
        [periodId],
      ),
    );
    preapprovalId = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ id: string }>(
            `insert into public.visitor_pre_approvals(
             society_id,created_by,unit_id,visitor_name,valid_from,valid_to,code
           ) values($1,$2,$3,'Away guest',now(),now()+interval '3 hours','123456')
           returning id`,
            [society, user('resident'), unit],
          )
        ).rows[0]!.id,
    );
  });

  afterAll(async () => database?.drop());

  it('rejects unlinked visitor and staff admission during active Away', async () => {
    const visitor = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ id: string }>(
            `insert into public.visitor_entries(
             society_id,created_by,unit_id,visitor_name,purpose,
             status,handled_by_guard_id,client_request_id
           ) values($1,$2,$3,'Unlinked guest','guest','pending',$4,$5)
           returning id`,
            [society, user('guard'), unit, guardId, crypto.randomUUID()],
          )
        ).rows[0]!.id,
    );
    expect(
      (
        await dbError(
          database.asSuperuser((client) =>
            client.query(
              `update public.visitor_entries
               set status='checked_in',checked_in_at=now(),decided_at=now(),
                   decision_source='guard_override',override_reason='Test'
               where id=$1`,
              [visitor],
            ),
          ),
        )
      ).code,
    ).toBe('42501');
    expect(
      (
        await dbError(
          database.asSuperuser((client) =>
            client.query(
              `insert into public.staff_attendance(
                 society_id,staff_id,unit_id,checked_in_by,check_in_guard_id
               ) values($1,$2,$3,$4,$5)`,
              [society, staffId, unit, user('guard'), guardId],
            ),
          ),
        )
      ).code,
    ).toBe('42501');
  });

  it('admits exactly the linked accepted helper and outside pass', async () => {
    const outside = (await call('resident', 'away_visit_save', [
      society,
      scheduleId,
      periodId,
      'outside',
      null,
      null,
      preapprovalId,
      new Date().toISOString(),
      new Date(Date.now() + 60 * 60000).toISOString(),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(outside).toBeTruthy();
    const helper = (await call('resident', 'away_visit_save', [
      society,
      scheduleId,
      periodId,
      'helper',
      null,
      staffId,
      null,
      new Date(Date.now() - 5 * 60000).toISOString(),
      new Date(Date.now() + 60 * 60000).toISOString(),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(
      (
        await dbError(
          call('resident', 'away_visit_save', [
            society,
            scheduleId,
            periodId,
            'helper',
            null,
            staffId,
            null,
            new Date(Date.now() - 4 * 60000).toISOString(),
            new Date(Date.now() + 30 * 60000).toISOString(),
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('23514');
    const linkedVisitor = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ id: string }>(
            `insert into public.visitor_entries(
             society_id,created_by,unit_id,visitor_name,purpose,source,
             pre_approval_id,status,decision_source,decided_at,
             handled_by_guard_id,client_request_id
           ) values($1,$2,$3,'Linked guest','guest','pre_approved',$4,
                    'approved','pre_approved',now(),$5,$6) returning id`,
            [
              society,
              user('guard'),
              unit,
              preapprovalId,
              guardId,
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
    );
    await database.asSuperuser((client) =>
      client.query(
        `update public.visitor_entries
         set status='checked_in',checked_in_at=now()
         where id=$1`,
        [linkedVisitor],
      ),
    );
    expect(helper).toBeTruthy();
    await database.asSuperuser((client) =>
      client.query(
        `insert into public.staff_attendance(
           society_id,staff_id,unit_id,checked_in_by,check_in_guard_id
         ) values($1,$2,$3,$4,$5)`,
        [society, staffId, unit, user('guard'), guardId],
      ),
    );
    const delivery = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ id: string }>(
            `insert into public.delivery_entries(
             society_id,created_by,unit_id,company,delivery_type,
             client_request_id,respond_by,handled_by_guard_id
           ) values($1,$2,$3,'Away parcel','parcel',$4,
                    now()+interval '5 minutes',$5) returning id`,
            [society, user('guard'), unit, crypto.randomUUID(), guardId],
          )
        ).rows[0]!.id,
    );
    expect(
      (
        await dbError(
          database.asSuperuser((client) =>
            client.query(
              `update public.delivery_entries
               set status='allowed',decision_source='resident',
                   decided_by=$2,decided_at=now(),updated_by=$2
               where id=$1`,
              [delivery, user('resident')],
            ),
          ),
        )
      ).code,
    ).toBe('23514');
    expect(
      (
        await dbError(
          call('admin', 'away_settings_set', [
            society,
            false,
            1,
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('23514');
  });

  it('filters hidden neighbours and privately reconfirms existing pending visits', async () => {
    const candidates = (await call('resident', 'away_visit_candidates_get', [
      society,
      unit,
    ])) as {
      neighbours: { membershipId: string }[];
    };
    expect(candidates.neighbours).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ membershipId: memberships.get('neighbour') }),
      ]),
    );
    const visit = (await call('resident', 'away_visit_save', [
      society,
      scheduleId,
      periodId,
      'neighbour',
      memberships.get('neighbour'),
      null,
      null,
      new Date(Date.now() + 80 * 60000).toISOString(),
      new Date(Date.now() + 100 * 60000).toISOString(),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    await call('neighbour', 'directory_protection_request', [
      society,
      neighbourUnit,
      'identity',
      'identity',
      null,
      'privacy',
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    const pendingBeforeConfirm = (await call(
      'neighbour',
      'away_pending_requests_get',
      [society],
    )) as { id: string }[];
    expect(pendingBeforeConfirm.some(({ id }) => id === visit)).toBe(false);
    const hiddenCandidates = (await call(
      'resident',
      'away_visit_candidates_get',
      [society, unit],
    )) as {
      neighbours: { membershipId: string }[];
    };
    expect(
      hiddenCandidates.neighbours.some(
        ({ membershipId }) => membershipId === memberships.get('neighbour'),
      ),
    ).toBe(false);
    expect(
      (
        await dbError(
          call('resident', 'away_visit_save', [
            society,
            scheduleId,
            periodId,
            'neighbour',
            memberships.get('neighbour'),
            null,
            null,
            new Date(Date.now() + 101 * 60000).toISOString(),
            new Date(Date.now() + 110 * 60000).toISOString(),
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('42501');
    const visits = (await call('resident', 'away_visits_get', [
      society,
      unit,
    ])) as {
      id: string;
      privacyConfirmationRequired: boolean;
      version: number;
    }[];
    const pending = visits.find(({ id }) => id === visit)!;
    expect(pending.privacyConfirmationRequired).toBe(true);
    await call('resident', 'away_visit_privacy_confirm', [
      society,
      visit,
      pending.version,
      crypto.randomUUID(),
    ]);
    const pendingAfterConfirm = (await call(
      'neighbour',
      'away_pending_requests_get',
      [society],
    )) as { id: string }[];
    expect(pendingAfterConfirm.some(({ id }) => id === visit)).toBe(true);
    await call('neighbour', 'away_visit_respond', [
      society,
      visit,
      true,
      pending.version + 1,
      crypto.randomUUID(),
    ]);
    const accepted = (await call('resident', 'away_visits_get', [
      society,
      unit,
    ])) as { id: string; status: string }[];
    expect(accepted.find(({ id }) => id === visit)?.status).toBe('accepted');
  });

  it('revokes accepted adult-neighbour visits on declaration withdrawal', async () => {
    const visit = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ id: string }>(
            `insert into public.away_visits(
               society_id,schedule_id,period_id,unit_id,visit_kind,
               target_membership_id,starts_at,ends_at,status,
               created_by,client_request_id,request_id
             ) values(
               $1,$2,$3,$4,'neighbour',$5,now(),now()+interval '30 minutes',
               'accepted',$6,$7,'synthetic-neighbour-visit'
             ) returning id`,
            [
              society,
              scheduleId,
              periodId,
              unit,
              memberships.get('neighbour'),
              user('resident'),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
    );
    await database.asSuperuser((client) =>
      client.query(
        `insert into public.away_invitations(
           society_id,visit_id,token_hash,recipient_membership_id,status,
           expires_at,created_by,request_id
         ) values($1,$2,$3,$4,'claimed',now()+interval '30 minutes',$5,$6)`,
        [
          society,
          visit,
          'a'.repeat(64),
          memberships.get('neighbour'),
          user('resident'),
          'synthetic-neighbour-invite',
        ],
      ),
    );
    await call('neighbour', 'membership_adult_declaration_set', [
      society,
      false,
      1,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    const revoked = await database.asSuperuser((client) =>
      client.query<{ visit_status: string; invitation_status: string }>(
        `select visit.status as visit_status, invitation.status as invitation_status
         from public.away_visits as visit
         join public.away_invitations as invitation
           on invitation.society_id=visit.society_id
          and invitation.visit_id=visit.id
         where visit.id=$1`,
        [visit],
      ),
    );
    expect(revoked.rows[0]).toEqual({
      visit_status: 'revoked',
      invitation_status: 'withdrawn',
    });
  });
});
