// Verify campaign privacy, voluntary support, Accounts proof, venue locks and final settlement.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';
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
  'guard',
  'foreignAdmin',
] as const;
type Actor = (typeof ACTORS)[number];

describe.skipIf(!hasDatabase)('event campaign database contracts', () => {
  let database: TestDatabase;
  const users = new Map<Actor, string>();
  let society = '';
  let foreignSociety = '';
  let account = '';
  let amenity = '';
  let unitId = '';
  let residentMembershipId = '';
  const today = '2026-12-19';

  const user = (actor: Actor) => {
    const id = users.get(actor);
    if (!id) throw new Error(`Missing ${actor}.`);
    return id;
  };
  const asActor = <T>(actor: Actor, run: (client: Client) => Promise<T>) =>
    database.asRole('authenticated', { sub: user(actor) }, run, {
      commit: true,
    });
  const call = async (actor: Actor, name: string, args: unknown[]) => {
    const placeholders = args.map((_, index) => `$${index + 1}`).join(',');
    const result = await asActor(actor, (client) =>
      client.query<{ value: unknown }>(
        `select public.${name}(${placeholders}) as value`,
        args,
      ),
    );
    return result.rows[0]?.value;
  };
  const saveCampaign = (
    actor: Actor = 'admin',
    title = 'Community dinner fund',
    targetSociety = society,
  ) =>
    call(actor, 'event_campaign_save', [
      targetSociety,
      null,
      null,
      title,
      'Fund the documented community dinner.',
      'all',
      [],
      3_000_000,
      2_500_000,
      'Use only for the dated dinner and related supplier costs.',
      'Clubhouse',
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      for (const actor of ACTORS) {
        const id = await newAuthUser(
          client,
          `event-campaign-${actor.toLowerCase()}@example.test`,
        );
        users.set(actor, id);
        await client.query(
          `insert into public.profiles(id,email,full_name)
           values($1,$2,$3)
           on conflict(id) do update set full_name=excluded.full_name`,
          [
            id,
            `event-campaign-${actor.toLowerCase()}@example.test`,
            `Synthetic ${actor}`,
          ],
        );
      }
      society = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Campaign A',$1) returning id`,
          [user('admin')],
        )
      ).rows[0]!.id;
      foreignSociety = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Campaign B',$1) returning id`,
          [user('foreignAdmin')],
        )
      ).rows[0]!.id;
      for (const actor of ACTORS) {
        await client.query(
          `insert into public.memberships(society_id,user_id,roles,status)
           values($1,$2,array[$3]::text[],'active')`,
          [
            actor === 'foreignAdmin' ? foreignSociety : society,
            user(actor),
            actor === 'admin' || actor === 'foreignAdmin' ? 'admin' : actor,
          ],
        );
      }
      await client.query(
        `insert into public.module_configs(society_id,module_key,enabled,settings)
         values
          ($1,'event',true,'{}'),
          ($1,'expense',true,'{"approval_threshold_paise":0}'),
          ($1,'amenity',true,'{}'),
          ($2,'event',true,'{}')`,
        [society, foreignSociety],
      );
      account = (
        await client.query<{ id: string }>(
          `insert into public.expense_accounts
            (society_id,name,account_type,opening_on,created_by,updated_by)
           values($1,'Campaign account','bank','2026-01-01',$2,$2)
           returning id`,
          [society, user('admin')],
        )
      ).rows[0]!.id;
      amenity = (
        await client.query<{ id: string }>(
          `insert into public.amenities
            (society_id,name,capacity,created_by,updated_by,client_request_id)
           values($1,'Clubhouse',100,$2,$2,$3)
           returning id`,
          [society, user('admin'), crypto.randomUUID()],
        )
      ).rows[0]!.id;
      residentMembershipId = (
        await client.query<{ id: string }>(
          `select id from public.memberships
           where society_id=$1 and user_id=$2`,
          [society, user('resident')],
        )
      ).rows[0]!.id;
      unitId = (
        await client.query<{ id: string }>(
          `insert into public.units(
             society_id,number,floor,active,created_by
           ) values($1,'A-101',1,true,$2) returning id`,
          [society, user('admin')],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.unit_occupants(
           society_id,unit_id,membership_id,relationship,is_primary,
           is_approver,status,created_by
         ) values($1,$2,$3,'owner',true,true,'active',$4)`,
        [society, unitId, residentMembershipId, user('admin')],
      );
    });
  });

  afterAll(async () => {
    await database?.drop();
  });

  it('keeps campaign records private and refuses outside roles and societies', async () => {
    const own = (await saveCampaign()) as string;
    for (const table of [
      'event_campaigns',
      'event_volunteers',
      'event_pledges',
      'event_contributions',
      'event_campaign_receipt_allocations',
      'event_campaign_receipt_reversals',
      'event_campaign_supplier_commitments',
      'event_campaign_spend_links',
      'event_campaign_refunds',
      'event_campaign_dispositions',
      'event_utilisation_versions',
    ]) {
      expect(
        (
          await dbError(
            asActor('admin', (client) =>
              client.query(`select * from public.${table}`),
            ),
          )
        ).code,
      ).toBe('42501');
    }
    expect(
      (await dbError(saveCampaign('foreignAdmin', 'Foreign', society))).code,
    ).toBe('42501');
    expect(
      (await dbError(saveCampaign('committee', 'Committee draft'))).code,
    ).toBe('42501');
    expect(
      (await dbError(call('guard', 'event_campaigns_get', [society]))).code,
    ).toBe('42501');
    const summary = (await call('resident', 'event_campaigns_get', [
      society,
    ])) as { campaigns: unknown[] };
    expect(summary.campaigns).toEqual([]);
    expect(
      (
        await dbError(
          call('foreignAdmin', 'event_campaign_summary_get', [society, own]),
        )
      ).code,
    ).toBe('42501');
  });

  it('keeps pledges revocable and references awaiting verification until admin proof', async () => {
    const campaign = (await saveCampaign('admin', 'Private support')) as string;
    await call('admin', 'event_campaign_publish', [
      society,
      campaign,
      1,
      crypto.randomUUID(),
    ]);
    const volunteer = (await call('resident', 'event_campaign_volunteer_opt', [
      society,
      campaign,
      true,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(volunteer).toBeTruthy();
    const pledge = (await call('resident', 'event_campaign_pledge_save', [
      society,
      campaign,
      300_000,
      true,
      true,
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(pledge).toBeTruthy();
    const contribution = (await call(
      'resident',
      'event_campaign_contribution_submit',
      [
        society,
        campaign,
        'donation',
        'Synthetic resident',
        300_000,
        'bank-ref-1',
        'private-proof',
        'Reported donation for the campaign.',
        true,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ],
    )) as string;
    const before = (await call('resident', 'event_campaign_summary_get', [
      society,
      campaign,
    ])) as { snapshot: { collected_paise: number; pledged_paise: number } };
    expect(before.snapshot.collected_paise).toBe(0);
    expect(before.snapshot.pledged_paise).toBe(300_000);
    await database.asSuperuser((client) =>
      client.query(
        `update public.module_configs
         set enabled=false
         where society_id=$1 and module_key='expense'`,
        [society],
      ),
    );
    const reviewClientId = crypto.randomUUID();
    const reviewRequestId = crypto.randomUUID();
    expect(
      (
        await dbError(
          call('admin', 'event_campaign_contribution_review', [
            society,
            contribution,
            'confirm',
            null,
            300_000,
            null,
            account,
            today,
            1,
            reviewClientId,
            reviewRequestId,
          ]),
        )
      ).code,
    ).toBe('22023');
    await database.asSuperuser((client) =>
      client.query(
        `update public.module_configs
         set enabled=true
         where society_id=$1 and module_key='expense'`,
        [society],
      ),
    );
    await call('admin', 'event_campaign_contribution_review', [
      society,
      contribution,
      'confirm',
      null,
      300_000,
      null,
      account,
      today,
      1,
      reviewClientId,
      reviewRequestId,
    ]);
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ count: string }>(
            `select count(*)::text as count
             from public.notifications
             where society_id=$1
               and user_id=$2
               and type='event_campaign_contribution'
               and entity_id=$3`,
            [society, user('resident'), contribution],
          )
          .then((result) => result.rows[0]!.count),
      ),
    ).toBe('1');
    await call('resident', 'event_campaign_pledge_save', [
      society,
      campaign,
      300_000,
      false,
      true,
      1,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    expect(
      (
        await dbError(
          call('admin', 'event_campaign_recognition_withdraw', [
            society,
            contribution,
            2,
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('42501');
    await call('resident', 'event_campaign_recognition_withdraw', [
      society,
      contribution,
      2,
      crypto.randomUUID(),
    ]);
    const after = (await call('resident', 'event_campaign_summary_get', [
      society,
      campaign,
    ])) as {
      snapshot: { collected_paise: number; pledged_paise: number };
      contributions: { reference: string | null }[];
      recognitions: string[];
    };
    expect(after.snapshot.collected_paise).toBe(300_000);
    expect(after.snapshot.pledged_paise).toBe(300_000);
    expect(after.contributions[0]?.reference).toBeNull();
    expect(after.recognitions).toEqual([]);
  });

  it('uses P82 locks to reserve and explicitly release a programme venue', async () => {
    const campaign = (await saveCampaign('admin', 'Venue campaign')) as string;
    const reservation = (await call('admin', 'event_campaign_venue_reserve', [
      society,
      campaign,
      amenity,
      '2099-12-20T03:00:00.000Z',
      '2099-12-20T05:00:00.000Z',
      50,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(reservation).toBeTruthy();
    expect(
      (
        await dbError(
          call('admin', 'event_campaign_venue_reserve', [
            society,
            (await saveCampaign('admin', 'Competing venue campaign')) as string,
            amenity,
            '2099-12-20T03:30:00.000Z',
            '2099-12-20T05:30:00.000Z',
            50,
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('40001');
    await call('admin', 'event_campaign_venue_release', [
      society,
      campaign,
      2,
      crypto.randomUUID(),
    ]);
  });

  it('serializes receipt claims and reopens linked support after reversal', async () => {
    const campaign = (await saveCampaign('admin', 'Receipt race')) as string;
    await call('admin', 'event_campaign_publish', [
      society,
      campaign,
      1,
      crypto.randomUUID(),
    ]);
    const submit = (amount: number, reference: string) =>
      call('resident', 'event_campaign_contribution_submit', [
        society,
        campaign,
        'donation',
        'Receipt race resident',
        amount,
        reference,
        'private-proof',
        'Synthetic donation for the shared receipt.',
        false,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]) as Promise<string>;
    const first = await submit(1_000, 'race-a');
    const second = await submit(500, 'race-b');
    const third = await submit(500, 'race-c');
    await call('admin', 'event_campaign_contribution_review', [
      society,
      first,
      'confirm',
      null,
      300,
      null,
      account,
      today,
      1,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    const receipt = await database.asSuperuser((client) =>
      client
        .query<{
          id: string;
          account_id: string;
          amount_paise: string;
          income_kind: string;
          counterparty: string;
        }>(
          `select entry.id,entry.account_id,entry.amount_paise::text,
                  entry.income_kind,entry.counterparty
           from public.event_campaign_receipt_allocations as allocation
           join public.expense_book_entries as entry
             on entry.society_id=allocation.society_id
            and entry.id=allocation.expense_entry_id
           where allocation.society_id=$1
             and allocation.contribution_id=$2`,
          [society, first],
        )
        .then((result) => result.rows[0]!),
    );
    const claims = await Promise.allSettled([
      call('admin', 'event_campaign_contribution_review', [
        society,
        second,
        'confirm',
        null,
        500,
        receipt.id,
        null,
        null,
        1,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]),
      call('admin', 'event_campaign_contribution_review', [
        society,
        third,
        'confirm',
        null,
        500,
        receipt.id,
        null,
        null,
        1,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]),
    ]);
    expect(claims.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      1,
    );
    expect(
      (
        claims.find(
          ({ status }) => status === 'rejected',
        ) as PromiseRejectedResult
      ).reason.code,
    ).toBe('22023');
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ total: string }>(
            `select sum(amount_paise)::text as total
             from public.event_campaign_receipt_allocations
             where expense_entry_id=$1`,
            [receipt.id],
          )
          .then((result) => result.rows[0]!.total),
      ),
    ).toBe('800');
    await database.asSuperuser((client) =>
      client.query(
        `insert into public.expense_book_entries(
           society_id,account_id,entry_date,direction,amount_paise,source,
           income_kind,reverses_entry_id,counterparty,reference,description,
           client_request_id,created_by
         ) values(
           $1,$2,$3,'out',$4,'reversal',$5,$6,$7,'campaign-reversal',
           'The verified campaign receipt was reversed.',
           $8,$9
         )`,
        [
          society,
          receipt.account_id,
          today,
          receipt.amount_paise,
          receipt.income_kind,
          receipt.id,
          receipt.counterparty,
          crypto.randomUUID(),
          user('admin'),
        ],
      ),
    );
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ count: string }>(
            `select count(*)::text as count
             from public.event_campaign_receipt_allocations
             where expense_entry_id=$1`,
            [receipt.id],
          )
          .then((result) => result.rows[0]!.count),
      ),
    ).toBe('0');
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ count: string }>(
            `select count(*)::text as count
             from public.event_campaign_receipt_reversals
             where expense_entry_id=$1`,
            [receipt.id],
          )
          .then((result) => result.rows[0]!.count),
      ),
    ).toBe('2');
    const reversalHistoryId = await database.asSuperuser((client) =>
      client
        .query<{ id: string }>(
          `select id
           from public.event_campaign_receipt_reversals
           where expense_entry_id=$1
           limit 1`,
          [receipt.id],
        )
        .then((result) => result.rows[0]!.id),
    );
    expect(
      (
        await dbError(
          database.asSuperuser((client) =>
            client.query(
              `update public.event_campaign_receipt_reversals
               set amount_paise=1
               where id=$1`,
              [reversalHistoryId],
            ),
          ),
        )
      ).code,
    ).toBe('55000');
    const reopened = await database.asSuperuser((client) =>
      client
        .query<{ status: string }>(
          `select status
           from public.event_contributions
           where id=any($1::uuid[])`,
          [[first, second, third]],
        )
        .then((result) => result.rows.map(({ status }) => status)),
    );
    expect(reopened).toEqual(['submitted', 'submitted', 'submitted']);
  });

  it('bounds event ticket references to the remaining household RSVP charge', async () => {
    const event = await database.asSuperuser((client) =>
      client
        .query<{ id: string }>(
          `insert into public.events(
             society_id,status,title,venue,starts_at,ends_at,
             rsvp_deadline,capacity,max_per_unit,contribution_type,
             contribution_paise,audience_scope,client_request_id,
             created_by,updated_by,published_at,published_by
           ) values(
             $1,'published','Ticketed dinner','Clubhouse',
             '2099-12-20T18:00:00+05:30','2099-12-20T21:00:00+05:30',
             '2099-12-19T18:00:00+05:30',100,4,'per_unit',50000,'all',$2,
             $3,$3,'2099-12-01T00:00:00+00:00',$3
           ) returning id`,
          [society, crypto.randomUUID(), user('admin')],
        )
        .then((result) => result.rows[0]!.id),
    );
    const rsvp = await database.asSuperuser((client) =>
      client
        .query<{ id: string }>(
          `insert into public.event_rsvps(
             society_id,event_id,unit_id,status,headcount,responded_by
           ) values($1,$2,$3,'going',1,$4) returning id`,
          [society, event, unitId, user('resident')],
        )
        .then((result) => result.rows[0]!.id),
    );
    await database.asSuperuser(async (client) => {
      const ledger = await client.query<{ id: string }>(
        `insert into public.billing_ledger_entries(
           society_id,unit_id,kind,direction,amount_paise,reason,created_by
         ) values($1,$2,'adjustment','debit',1000,'Ticket charge',$3)
         returning id`,
        [society, unitId, user('admin')],
      );
      await client.query(
        `insert into public.event_rsvp_charges(
           society_id,event_id,rsvp_id,unit_id,ledger_entry_id,
           direction,amount_paise,reason,created_by
         ) values($1,$2,$3,$4,$5,'debit',1000,'rsvp',$6)`,
        [society, event, rsvp, unitId, ledger.rows[0]!.id, user('admin')],
      );
    });
    const campaign = (await call('admin', 'event_campaign_save', [
      society,
      null,
      event,
      'Ticket proof campaign',
      'Match the linked dinner ticket.',
      'event',
      [],
      500,
      500,
      'Use only for the linked dinner ticket.',
      null,
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    await call('admin', 'event_campaign_publish', [
      society,
      campaign,
      1,
      crypto.randomUUID(),
    ]);
    const contribution = (await call(
      'resident',
      'event_campaign_contribution_submit',
      [
        society,
        campaign,
        'payment_reference',
        'Ticket payer',
        1200,
        'ticket-mixed-ref',
        'private-ticket-proof',
        'Mixed payment for the linked event ticket.',
        false,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ],
    )) as string;
    const requestId = crypto.randomUUID();
    const reviewArgs = [
      society,
      contribution,
      'confirm',
      null,
      1100,
      null,
      account,
      today,
      1,
      requestId,
      requestId,
    ];
    expect(
      (
        await dbError(
          call('admin', 'event_campaign_contribution_review', reviewArgs),
        )
      ).code,
    ).toBe('22023');
    reviewArgs[4] = 500;
    await call('admin', 'event_campaign_contribution_review', reviewArgs);
    const linked = await database.asSuperuser((client) =>
      client
        .query<{ amount_paise: string }>(
          `select amount_paise::text
           from public.event_campaign_receipt_allocations
           where contribution_id=$1`,
          [contribution],
        )
        .then((result) => result.rows[0]!.amount_paise),
    );
    expect(linked).toBe('500');
    const parallelReference = (reference: string) =>
      call('resident', 'event_campaign_contribution_submit', [
        society,
        campaign,
        'payment_reference',
        'Parallel ticket payer',
        300,
        reference,
        'private-ticket-proof',
        'Mixed ticket payment from a distinct receipt.',
        false,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]) as Promise<string>;
    const parallelA = await parallelReference('parallel-ticket-a');
    const parallelB = await parallelReference('parallel-ticket-b');
    const parallelClaims = await Promise.allSettled(
      [parallelA, parallelB].map((id) =>
        call('admin', 'event_campaign_contribution_review', [
          society,
          id,
          'confirm',
          null,
          300,
          null,
          account,
          today,
          1,
          crypto.randomUUID(),
          crypto.randomUUID(),
        ]),
      ),
    );
    expect(
      parallelClaims.filter(({ status }) => status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      (
        parallelClaims.find(
          ({ status }) => status === 'rejected',
        ) as PromiseRejectedResult
      ).reason.code,
    ).toBe('22023');
  });

  it('reconciles verified income, explicit spend, refund and restricted surplus', async () => {
    const campaign = (await saveCampaign('admin', 'Reconciliation')) as string;
    await call('admin', 'event_campaign_publish', [
      society,
      campaign,
      1,
      crypto.randomUUID(),
    ]);
    const contribution = async (
      kind: 'donation' | 'sponsorship' | 'payment_reference',
      amount: number,
      actor: Actor,
      recognitionEnabled = false,
    ) => {
      const id = (await call(actor, 'event_campaign_contribution_submit', [
        society,
        campaign,
        kind,
        `${kind} synthetic`,
        amount,
        `ref-${kind}`,
        'private-proof',
        'Synthetic campaign support.',
        recognitionEnabled,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ])) as string;
      await call('admin', 'event_campaign_contribution_review', [
        society,
        id,
        'confirm',
        null,
        amount,
        null,
        account,
        today,
        1,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]);
      return id;
    };
    const ticket = await contribution('payment_reference', 500_000, 'resident');
    await contribution('donation', 1_500_000, 'resident');
    await contribution('sponsorship', 1_000_000, 'admin', true);
    expect(
      await call('resident', 'event_campaign_recognitions_get', [
        society,
        campaign,
      ]),
    ).toEqual(['sponsorship synthetic']);
    expect(
      await call('committee', 'event_campaign_recognitions_get', [
        society,
        campaign,
      ]),
    ).toEqual([]);
    expect(
      (await call('committee', 'event_campaign_summary_get', [
        society,
        campaign,
      ])) as { recognitions: string[] },
    ).toMatchObject({ recognitions: [] });
    expect(
      (await call('resident', 'event_campaign_summary_get', [
        society,
        campaign,
      ])) as { recognitions: string[] },
    ).toMatchObject({ recognitions: ['sponsorship synthetic'] });

    const spend = (
      await database.asSuperuser(async (client) =>
        client.query<{ id: string }>(
          `with category as (
             insert into public.expense_categories(society_id,name,created_by,updated_by)
             values($1,'Campaign dinner',$2,$2) returning id
           ), expense as (
             insert into public.expenses(
               society_id,account_id,category_id,spent_on,payee,amount_paise,
               payment_mode,approval_required,status,client_request_id,created_by,updated_by
             )
             select $1,$3,category.id,'2026-12-19','Synthetic caterer',2400000,
               'bank',false,'posted',$4,$2,$2
             from category returning id
           )
           insert into public.expense_book_entries(
             society_id,account_id,entry_date,direction,amount_paise,source,
             expense_id,category_id,counterparty,created_by
           )
           select $1,$3,'2026-12-19','out',2400000,'expense',
             expense.id,(select id from category),'Synthetic caterer',$2
           from expense returning id`,
          [society, user('admin'), account, crypto.randomUUID()],
        ),
      )
    ).rows[0]!.id;
    await call('admin', 'event_campaign_spend_link', [
      society,
      campaign,
      null,
      spend,
      2_400_000,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    await call('admin', 'event_campaign_refund_record', [
      society,
      campaign,
      ticket,
      100_000,
      today,
      'refund-ref-1',
      'private-refund-proof',
      'Return the unused ticket share.',
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    await call('admin', 'event_campaign_disposition_save', [
      society,
      campaign,
      'carry_same_purpose',
      500_000,
      'Meeting minute 2026-12-19',
      null,
      'Retain the restricted surplus for the documented dinner purpose.',
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    await call('admin', 'event_campaign_utilisation_publish', [
      society,
      campaign,
      'final',
      crypto.randomUUID(),
    ]);
    const summary = (await call('committee', 'event_campaign_summary_get', [
      society,
      campaign,
    ])) as { snapshot: { collected_paise: number; restricted_paise: number } };
    expect(summary.snapshot.collected_paise).toBe(3_000_000);
    expect(summary.snapshot.restricted_paise).toBe(500_000);
  });
});
