// Verify finite Away schedules, linked visits and live gate policy.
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
  'resident',
  'remaining',
  'neighbour',
  'guard',
] as const;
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
             is_approver,
             status,created_by
           ) values($1,$2,$3,'owner',true,true,'active',$4) returning id`,
          [society, unit, memberships.get('resident'), user('admin')],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.unit_occupants(
           society_id,unit_id,membership_id,relationship,is_primary,
           status,created_by
         ) values($1,$2,$3,'family',false,'active',$4)`,
        [society, unit, memberships.get('remaining'), user('admin')],
      );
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
         values($1,'core',true,'{}'),($1,'directory',true,'{}'),
               ($1,'staff',true,'{}'),($1,'visitor',true,'{}'),
               ($1,'delivery',true,'{}')`,
        [society],
      );
      await client.query(
        `update public.memberships
         set adult_declared_at=now(),adult_declaration_version=1
         where id=any($1::uuid[])`,
        [[memberships.get('resident'), memberships.get('remaining')]],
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
    const periods = [
      { startsAt: starts.toISOString(), endsAt: ends.toISOString() },
    ];
    const review = (await call('resident', 'away_schedule_review', [
      society,
      unit,
      JSON.stringify(periods),
    ])) as { fingerprint: string };
    scheduleId = (await call('resident', 'away_schedule_save_reviewed', [
      society,
      unit,
      'once',
      JSON.stringify(periods),
      'new',
      review.fingerprint,
      true,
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

  it('merges touching schedules before the 90-day reviewed extension boundary', async () => {
    const day = 24 * 60 * 60 * 1000;
    const firstStart = new Date(Date.now() + 10 * day);
    const firstEnd = new Date(firstStart.getTime() + 45 * day);
    const secondEnd = new Date(firstEnd.getTime() + 45 * day);
    const thirdEnd = new Date(secondEnd.getTime() + day);
    const reviewAndSave = async (
      startsAt: Date,
      endsAt: Date,
      purpose: 'new' | 'extension',
    ) => {
      const periods = [
        { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
      ];
      const review = (await call('resident', 'away_schedule_review', [
        society,
        unit,
        JSON.stringify(periods),
      ])) as { fingerprint: string; requiresExtension: boolean };
      return {
        review,
        saved: call('resident', 'away_schedule_save_reviewed', [
          society,
          unit,
          'once',
          JSON.stringify(periods),
          purpose,
          review.fingerprint,
          true,
          crypto.randomUUID(),
          crypto.randomUUID(),
        ]),
      };
    };
    const first = await reviewAndSave(firstStart, firstEnd, 'new');
    expect(first.review.requiresExtension).toBe(false);
    await first.saved;
    const second = await reviewAndSave(firstEnd, secondEnd, 'new');
    expect(second.review.requiresExtension).toBe(false);
    await second.saved;
    const third = await reviewAndSave(secondEnd, thirdEnd, 'new');
    expect(third.review.requiresExtension).toBe(true);
    expect((await dbError(third.saved)).code).toBe('22023');
    const extended = await reviewAndSave(secondEnd, thirdEnd, 'extension');
    expect(extended.review.requiresExtension).toBe(true);
    expect(await extended.saved).toBeTruthy();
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
      true,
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
      true,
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
            true,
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

  it('atomically applies Keep and Block source decisions to visitor admission', async () => {
    const passIds = await database.asSuperuser(async (client) => {
      const rows = await client.query<{ id: string; visitor_name: string }>(
        `insert into public.visitor_pre_approvals(
           society_id,created_by,unit_id,visitor_name,valid_from,valid_to,code
         ) values
           ($1,$2,$3,'Reviewed keep',now()-interval '1 minute',now()+interval '1 hour','654321'),
           ($1,$2,$3,'Reviewed block',now()-interval '1 minute',now()+interval '1 hour','654322')
         returning id,visitor_name`,
        [society, user('resident'), unit],
      );
      return rows.rows
        .sort((left, right) =>
          left.visitor_name.localeCompare(right.visitor_name),
        )
        .map(({ id }) => id);
    });
    const deliveryIds = await database.asSuperuser(async (client) => {
      return (
        await client.query<{ id: string; company: string }>(
          `insert into public.delivery_entries(
             society_id,created_by,unit_id,company,delivery_type,
             client_request_id,respond_by,handled_by_guard_id
           ) values
             ($1,$2,$3,'Return courier','parcel',$4,now()+interval '10 minutes',$6),
             ($1,$2,$3,'Waiting courier','food',$5,now()+interval '10 minutes',$6)
           returning id,company`,
          [
            society,
            user('guard'),
            unit,
            crypto.randomUUID(),
            crypto.randomUUID(),
            guardId,
          ],
        )
      ).rows.sort((left, right) => left.company.localeCompare(right.company));
    });
    const periods = [
      {
        startsAt: new Date(Date.now() - 30_000).toISOString(),
        endsAt: new Date(Date.now() + 30 * 60000).toISOString(),
      },
    ];
    const review = (await call('resident', 'away_schedule_review', [
      society,
      unit,
      JSON.stringify(periods),
    ])) as { fingerprint: string };
    await call('resident', 'away_schedule_save_reviewed', [
      society,
      unit,
      'once',
      JSON.stringify(periods),
      'extension',
      review.fingerprint,
      true,
      crypto.randomUUID(),
      crypto.randomUUID(),
      JSON.stringify([
        {
          sourceKind: 'visitor_pass',
          sourceId: passIds[1],
          decision: 'keep',
          startsAt: periods[0]!.startsAt,
          endsAt: periods[0]!.endsAt,
        },
        {
          sourceKind: 'visitor_pass',
          sourceId: passIds[0],
          decision: 'block',
          startsAt: periods[0]!.startsAt,
          endsAt: periods[0]!.endsAt,
        },
        {
          sourceKind: 'delivery',
          sourceId: deliveryIds[0]!.id,
          decision: 'return',
          startsAt: periods[0]!.startsAt,
          endsAt: periods[0]!.endsAt,
        },
        {
          sourceKind: 'delivery',
          sourceId: deliveryIds[1]!.id,
          decision: 'wait',
          startsAt: periods[0]!.startsAt,
          endsAt: periods[0]!.endsAt,
        },
      ]),
    ]);
    const entries = await database.asSuperuser(async (client) => {
      return (
        await client.query<{ id: string; pre_approval_id: string }>(
          `insert into public.visitor_entries(
             society_id,created_by,unit_id,visitor_name,purpose,status,
             source,pre_approval_id,decision_source,decided_by,decided_at,
             handled_by_guard_id,client_request_id
           ) values
             ($1,$2,$3,'Reviewed keep','guest','approved','pre_approved',$4,'pre_approved',$2,now(),$6,$7),
             ($1,$2,$3,'Reviewed block','guest','approved','pre_approved',$5,'pre_approved',$2,now(),$6,$8)
           returning id,pre_approval_id`,
          [
            society,
            user('resident'),
            unit,
            passIds[1],
            passIds[0],
            guardId,
            crypto.randomUUID(),
            crypto.randomUUID(),
          ],
        )
      ).rows;
    });
    const keepEntry = entries.find(
      ({ pre_approval_id }) => pre_approval_id === passIds[1],
    )!;
    const blockEntry = entries.find(
      ({ pre_approval_id }) => pre_approval_id === passIds[0],
    )!;
    await database.asSuperuser((client) =>
      client.query(
        `update public.visitor_entries
         set status='checked_in',checked_in_at=now()
         where id=$1`,
        [keepEntry.id],
      ),
    );
    expect(
      (
        await dbError(
          database.asSuperuser((client) =>
            client.query(
              `update public.visitor_entries
               set status='checked_in',checked_in_at=now()
               where id=$1`,
              [blockEntry.id],
            ),
          ),
        )
      ).code,
    ).toBe('42501');
    const deliveryStates = await database.asSuperuser((client) =>
      client.query<{ company: string; status: string }>(
        `select company,status
         from public.delivery_entries
         where id=any($1::uuid[])
         order by company`,
        [deliveryIds.map(({ id }) => id)],
      ),
    );
    expect(deliveryStates.rows).toEqual([
      { company: 'Return courier', status: 'denied' },
      { company: 'Waiting courier', status: 'pending_response' },
    ]);
    const freshFood = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ id: string }>(
            `insert into public.delivery_entries(
               society_id,created_by,unit_id,company,delivery_type,
               client_request_id,respond_by,handled_by_guard_id
             ) values($1,$2,$3,'Fresh groceries','grocery',$4,
                      now()+interval '10 minutes',$5)
             returning id`,
            [society, user('guard'), unit, crypto.randomUUID(), guardId],
          )
        ).rows[0]!.id,
    );
    await call('resident', 'away_delivery_decide', [
      society,
      freshFood,
      'allowed',
      crypto.randomUUID(),
    ]);
    const freshResult = await database.asSuperuser((client) =>
      client.query<{ status: string }>(
        'select status from public.delivery_entries where id=$1',
        [freshFood],
      ),
    );
    expect(freshResult.rows[0]!.status).toBe('allowed');
    const legacyDesk = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ id: string }>(
            `insert into public.delivery_entries(
               society_id,created_by,unit_id,company,delivery_type,
               client_request_id,respond_by,handled_by_guard_id
             ) values($1,$2,$3,'No custody desk','parcel',$4,
                      now()+interval '10 minutes',$5)
             returning id`,
            [society, user('guard'), unit, crypto.randomUUID(), guardId],
          )
        ).rows[0]!.id,
    );
    expect(
      (
        await dbError(
          call('resident', 'delivery_respond', [
            legacyDesk,
            'left_at_gate',
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('42501');
  });

  it('keeps Directory-off neighbours private until household confirmation', async () => {
    await database.asSuperuser((client) =>
      client.query(
        `update public.module_configs
         set enabled=false
         where society_id=$1 and module_key='directory'`,
        [society],
      ),
    );
    const candidates = (await call('resident', 'away_visit_candidates_get', [
      society,
      unit,
    ])) as { neighbours: unknown[] };
    expect(candidates.neighbours).toEqual([]);
    const secret = 'private-neighbour-secret';
    const tokenHash = (await import('node:crypto'))
      .createHash('sha256')
      .update(secret)
      .digest('hex');
    const invitation = (await call(
      'resident',
      'away_neighbour_invitation_issue',
      [
        society,
        scheduleId,
        periodId,
        new Date(Date.now() + 70 * 60000).toISOString(),
        new Date(Date.now() + 90 * 60000).toISOString(),
        tokenHash,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ],
    )) as string;
    const claim = await call('neighbour', 'away_neighbour_invitation_claim', [
      society,
      tokenHash,
      crypto.randomUUID(),
    ]);
    expect(claim).toBe(invitation);
    expect(
      (
        await dbError(
          call('neighbour', 'away_neighbour_invitation_claim', [
            society,
            tokenHash,
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('42501');
    const listed = (await call('resident', 'away_neighbour_invitations_get', [
      society,
      unit,
    ])) as {
      id: string;
      recipientName: string | null;
      recipientUnit: string | null;
      status: string;
      version: number;
    }[];
    const claimed = listed.find(({ id }) => id === invitation)!;
    expect(claimed).toMatchObject({
      recipientName: 'neighbour',
      recipientUnit: 'B-202',
      status: 'claimed',
      version: 2,
    });
    const visit = (await call('resident', 'away_neighbour_invitation_confirm', [
      society,
      invitation,
      claimed.version,
      crypto.randomUUID(),
    ])) as string;
    const pending = (await call('neighbour', 'away_pending_requests_get', [
      society,
    ])) as { id: string; version: number }[];
    expect(pending).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: visit })]),
    );
    await call('neighbour', 'away_visit_respond', [
      society,
      visit,
      true,
      pending.find(({ id }) => id === visit)!.version,
      crypto.randomUUID(),
    ]);
    const accepted = (await call('resident', 'away_visits_get', [
      society,
      unit,
    ])) as { id: string; status: string; version: number }[];
    const visitRow = accepted.find(({ id }) => id === visit)!;
    expect(visitRow.status).toBe('accepted');
    await call('resident', 'away_visit_revoke', [
      society,
      visit,
      visitRow.version,
      crypto.randomUUID(),
    ]);
    const invitationState = await database.asSuperuser((client) =>
      client.query<{ status: string }>(
        'select status from public.away_invitations where id=$1',
        [invitation],
      ),
    );
    expect(invitationState.rows[0]!.status).toBe('withdrawn');
    await database.asSuperuser((client) =>
      client.query(
        `update public.module_configs
         set enabled=true
         where society_id=$1 and module_key='directory'`,
        [society],
      ),
    );
  });

  it('saves selected caretaker dates together and consumes one early reply at entry', async () => {
    const periods = [0, 1].map((day) => {
      const starts = new Date(Date.now() + (10 + day) * 24 * 60 * 60 * 1000);
      return {
        startsAt: starts.toISOString(),
        endsAt: new Date(starts.getTime() + 60 * 60000).toISOString(),
      };
    });
    const review = (await call('resident', 'away_schedule_review', [
      society,
      unit,
      JSON.stringify(periods),
    ])) as { fingerprint: string };
    const batchSchedule = (await call(
      'resident',
      'away_schedule_save_reviewed',
      [
        society,
        unit,
        'custom',
        JSON.stringify(periods),
        'extension',
        review.fingerprint,
        true,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ],
    )) as string;
    const scheduleRows = (await call('resident', 'away_schedules_get', [
      society,
      unit,
    ])) as { id: string; periods: { id: string }[] }[];
    const scheduledPeriods = scheduleRows.find(
      ({ id }) => id === batchSchedule,
    )!.periods;
    const visitIds = (await call('resident', 'away_visit_batch_save', [
      society,
      batchSchedule,
      'helper',
      null,
      staffId,
      null,
      JSON.stringify([
        {
          periodId: scheduledPeriods[0]!.id,
          startsAt: periods[0]!.startsAt,
          endsAt: periods[0]!.endsAt,
          earlyMinutes: 0,
          agreementConfirmed: true,
        },
        {
          periodId: scheduledPeriods[1]!.id,
          startsAt: periods[1]!.startsAt,
          endsAt: periods[1]!.endsAt,
          earlyMinutes: 5,
          agreementConfirmed: true,
        },
      ]),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string[];
    expect(visitIds).toHaveLength(2);
    await database.asSuperuser(async (client) => {
      await client.query(
        `update public.staff_attendance
         set checked_out_at=now(),checked_out_by=$5,check_out_guard_id=$3
         where society_id=$1 and staff_id=$2 and unit_id=$4
           and checked_out_at is null`,
        [society, staffId, guardId, unit, user('guard')],
      );
      await client.query(
        `update public.away_visits
         set status='consumed'
         where society_id=$1 and unit_id=$2
           and visit_kind='helper'
           and id<>$3
           and status='accepted'`,
        [society, unit, visitIds[0]],
      );
      await client.query(
        `update public.away_periods
         set starts_at=now()-interval '1 minute',
             ends_at=now()+interval '1 hour',
             status='active'
         where id=$1`,
        [scheduledPeriods[0]!.id],
      );
      await client.query(
        `update public.away_visits
         set starts_at=now()+interval '4 minutes',
             ends_at=now()+interval '45 minutes',
             early_minutes=0
         where id=$1`,
        [visitIds[0]],
      );
    });
    const request = (await call('guard', 'away_helper_request_once', [
      society,
      visitIds[0],
      guardId,
      crypto.randomUUID(),
    ])) as string;
    await call('resident', 'away_helper_respond', [
      society,
      request,
      'allow_once',
      crypto.randomUUID(),
    ]);
    await database.asSuperuser((client) =>
      client.query(
        `insert into public.staff_attendance(
           society_id,staff_id,unit_id,checked_in_by,check_in_guard_id
         ) values($1,$2,$3,$4,$5)`,
        [society, staffId, unit, user('guard'), guardId],
      ),
    );
    const consumed = await database.asSuperuser((client) =>
      client.query<{ status: string; allow_expires_at: string | null }>(
        `select status,allow_expires_at::text
         from public.away_helper_requests
         where id=$1`,
        [request],
      ),
    );
    expect(consumed.rows[0]).toMatchObject({ status: 'consumed' });
    expect(consumed.rows[0]!.allow_expires_at).toBeTruthy();
    expect(
      (
        await dbError(
          call('guard', 'away_helper_request_once', [
            society,
            visitIds[0],
            guardId,
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('23505');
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
    await database.asSuperuser((client) =>
      client.query(
        `update public.module_configs
         set enabled=false
         where society_id=$1 and module_key='staff'`,
        [society],
      ),
    );
    const revokedOnDisable = await database.asSuperuser((client) =>
      client.query<{ count: number }>(
        `select count(*)::int as count
         from public.away_visits
         where id=any($1::uuid[]) and status='revoked'`,
        [visitIds],
      ),
    );
    expect(revokedOnDisable.rows[0]!.count).toBe(1);
    await database.asSuperuser((client) =>
      client.query(
        `update public.module_configs
         set enabled=true
         where society_id=$1 and module_key='staff'`,
        [society],
      ),
    );
    const stillRevoked = await database.asSuperuser((client) =>
      client.query<{ count: number }>(
        `select count(*)::int as count
         from public.away_visits
         where id=any($1::uuid[]) and status='revoked'`,
        [visitIds],
      ),
    );
    expect(stillRevoked.rows[0]!.count).toBe(1);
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

  it('reviews one future edit and returns every active occurrence from one flat review', async () => {
    const schedule = (
      (await call('resident', 'away_schedules_get', [society, unit])) as {
        id: string;
        version: number;
        periods: {
          id: string;
          startsAt: string;
          endsAt: string;
          status: string;
        }[];
      }[]
    ).find(({ periods }) =>
      periods.some((period) => period.status === 'scheduled'),
    )!;
    const future = schedule.periods.find(
      (period) => period.status === 'scheduled',
    )!;
    const replacement = [
      {
        startsAt: new Date(
          Date.parse(future.startsAt) + 60 * 60000,
        ).toISOString(),
        endsAt: new Date(Date.parse(future.endsAt) + 60 * 60000).toISOString(),
      },
    ];
    const editReview = (await call('resident', 'away_schedule_edit_review', [
      society,
      schedule.id,
      [future.id],
      JSON.stringify(replacement),
    ])) as { fingerprint: string };
    await call('resident', 'away_schedule_edit_reviewed', [
      society,
      schedule.id,
      [future.id],
      JSON.stringify(replacement),
      editReview.fingerprint,
      schedule.version,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    const edited = await database.asSuperuser((client) =>
      client.query<{ old_status: string; replacements: number }>(
        `select
           old.status as old_status,
           (
             select count(*)::int
             from public.away_periods as replacement
             where replacement.schedule_id=old.schedule_id
               and replacement.id<>old.id
               and replacement.status='scheduled'
               and replacement.starts_at=$2
           ) as replacements
         from public.away_periods as old
         where old.id=$1`,
        [future.id, replacement[0]!.startsAt],
      ),
    );
    expect(edited.rows[0]).toEqual({
      old_status: 'cancelled',
      replacements: 1,
    });

    const returnReview = (await call('resident', 'away_flat_return_review', [
      society,
      unit,
    ])) as { fingerprint: string; currentPeriods: { id: string }[] };
    expect(returnReview.currentPeriods.length).toBeGreaterThan(0);
    await call('resident', 'away_flat_return', [
      society,
      unit,
      false,
      returnReview.fingerprint,
      crypto.randomUUID(),
    ]);
    const remainingActive = (await call('resident', 'away_schedules_get', [
      society,
      unit,
    ])) as { periods: { status: string }[] }[];
    expect(
      remainingActive
        .flatMap(({ periods }) => periods)
        .some(({ status }) => status === 'active'),
    ).toBe(false);
    const activeDecisions = await database.asSuperuser((client) =>
      client.query<{ count: number }>(
        `select count(*)::int as count
         from public.away_source_decisions
         where society_id=$1 and unit_id=$2 and active`,
        [society, unit],
      ),
    );
    expect(activeDecisions.rows[0]!.count).toBe(0);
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

  it('deduplicates day-before reminders and purges per-occurrence private detail after 30 days', async () => {
    const today = await database.asSuperuser((client) =>
      client
        .query<{ value: string }>(
          'select private.preservation_today($1)::text as value',
          [society],
        )
        .then(({ rows }) => rows[0]!.value),
    );
    const tomorrow = new Date(`${today}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const startsAt = `${tomorrow.toISOString().slice(0, 10)}T09:00:00+05:30`;
    const endsAt = `${tomorrow.toISOString().slice(0, 10)}T18:00:00+05:30`;
    const periods = [{ startsAt, endsAt }];
    const review = (await call('resident', 'away_schedule_review', [
      society,
      unit,
      JSON.stringify(periods),
    ])) as { fingerprint: string };
    const reminderSchedule = (await call(
      'resident',
      'away_schedule_save_reviewed',
      [
        society,
        unit,
        'once',
        JSON.stringify(periods),
        'extension',
        review.fingerprint,
        true,
        crypto.randomUUID(),
        crypto.randomUUID(),
        '[]',
      ],
    )) as string;
    const run = async () =>
      database.asRole(
        'service_role',
        null,
        (client) =>
          client
            .query<{ value: Record<string, number> }>(
              'select public.away_daily_run($1,$2) as value',
              [today, crypto.randomUUID()],
            )
            .then(({ rows }) => rows[0]!.value),
        { commit: true },
      );
    const first = await run();
    const second = await run();
    expect(first.reminders).toBeGreaterThan(0);
    expect(second.reminders).toBe(0);
    const reminders = await database.asSuperuser((client) =>
      client.query<{ count: number }>(
        `select count(*)::int as count
         from public.away_actions
         where schedule_id=$1 and action in ('reminder_start','reminder_end')`,
        [reminderSchedule],
      ),
    );
    expect(reminders.rows[0]!.count).toBe(1);

    const retentionPeriod = await database.asSuperuser(async (client) => {
      const period = (
        await client.query<{ id: string; schedule_id: string }>(
          `select id,schedule_id
           from public.away_periods
           where schedule_id<>$1 and society_id=$2
           order by starts_at
           limit 1`,
          [reminderSchedule, society],
        )
      ).rows[0]!;
      await client.query(
        `update public.away_periods
         set starts_at=now()-interval '32 days',
             ends_at=now()-interval '31 days',
             status='ended',
             state_changed_at=now()-interval '31 days'
         where id=$1`,
        [period.id],
      );
      const visit = (
        await client.query<{ id: string }>(
          `insert into public.away_visits(
             society_id,schedule_id,period_id,unit_id,visit_kind,
             target_membership_id,starts_at,ends_at,status,
             created_by,client_request_id,request_id
           ) values(
             $1,$2,$3,$4,'neighbour',$5,now()-interval '32 days',
             now()-interval '31 days','revoked',$6,$7,$8
           ) returning id`,
          [
            society,
            period.schedule_id,
            period.id,
            unit,
            memberships.get('neighbour'),
            user('resident'),
            crypto.randomUUID(),
            crypto.randomUUID(),
          ],
        )
      ).rows[0]!.id;
      return { ...period, visit };
    });
    await run();
    const retained = await database.asSuperuser(async (client) => {
      const [period, visit, review] = await Promise.all([
        client.query(
          'select count(*)::int as count from public.away_periods where id=$1',
          [retentionPeriod.id],
        ),
        client.query(
          'select count(*)::int as count from public.away_visits where id=$1',
          [retentionPeriod.visit],
        ),
        client.query(
          `select count(*)::int as count
           from public.away_schedule_reviews
           where schedule_id=$1`,
          [retentionPeriod.schedule_id],
        ),
      ]);
      return {
        period: period.rows[0]!.count,
        visit: visit.rows[0]!.count,
        review: review.rows[0]!.count,
      };
    });
    expect(retained).toEqual({ period: 0, visit: 0, review: 0 });
  });

  it('keeps future plans for a continuing original and revokes departing access', async () => {
    const future = (
      (await call('remaining', 'away_schedules_get', [society, unit])) as {
        periods: { status: string }[];
      }[]
    ).some(({ periods }) =>
      periods.some(({ status }) => status === 'scheduled'),
    );
    expect(future).toBe(true);
    await database.asSuperuser((client) =>
      client.query(
        `update public.unit_occupants
         set status='ended',ended_at=current_date
         where id=$1`,
        [ownerLink],
      ),
    );
    const remaining = await database.asSuperuser((client) =>
      client.query<{ scheduled: number; revoked: number }>(
        `select
           (
             select count(*)::int
             from public.away_periods
             where society_id=$1 and unit_id=$2 and status='scheduled'
           ) as scheduled,
           (
             select count(*)::int
             from public.away_visits
             where society_id=$1 and unit_id=$2
               and created_by=$3 and status='revoked'
           ) as revoked`,
        [society, unit, user('resident')],
      ),
    );
    expect(remaining.rows[0]!.scheduled).toBeGreaterThan(0);
    expect(remaining.rows[0]!.revoked).toBeGreaterThan(0);
  });
});
