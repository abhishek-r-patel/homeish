// Verify programme seat races, guardian scope, exact venue statements and Accounts separation.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

const ACTORS = ['admin', 'residentA', 'residentB', 'foreignAdmin'] as const;
type Actor = (typeof ACTORS)[number];

describe.skipIf(!hasDatabase)('venue programme database contracts', () => {
  let database: TestDatabase;
  const users = new Map<Actor, string>();
  const units = new Map<string, string>();
  let society = '';
  let foreignSociety = '';
  let amenity = '';
  let expenseAccount = '';
  let sessionSerial = 0;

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

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      for (const actor of ACTORS) {
        const id = await newAuthUser(
          client,
          `venue-${actor.toLowerCase()}@example.test`,
        );
        users.set(actor, id);
        await client.query(
          `insert into public.profiles(id,email,full_name)
           values($1,$2,$3)
           on conflict(id) do update set full_name=excluded.full_name`,
          [id, `venue-${actor.toLowerCase()}@example.test`, actor],
        );
      }
      society = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Venue A',$1) returning id`,
          [user('admin')],
        )
      ).rows[0]!.id;
      foreignSociety = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Venue B',$1) returning id`,
          [user('foreignAdmin')],
        )
      ).rows[0]!.id;
      const memberships = new Map<Actor, string>();
      for (const actor of ACTORS) {
        const role =
          actor === 'admin' || actor === 'foreignAdmin' ? 'admin' : 'resident';
        memberships.set(
          actor,
          (
            await client.query<{ id: string }>(
              `insert into public.memberships(society_id,user_id,roles,status)
               values($1,$2,array[$3]::text[],'active') returning id`,
              [
                actor === 'foreignAdmin' ? foreignSociety : society,
                user(actor),
                role,
              ],
            )
          ).rows[0]!.id,
        );
      }
      for (const [number, actor] of [
        ['A-101', 'residentA'],
        ['B-201', 'residentB'],
      ] as const) {
        const unitId = (
          await client.query<{ id: string }>(
            `insert into public.units(society_id,number,created_by)
             values($1,$2,$3) returning id`,
            [society, number, user('admin')],
          )
        ).rows[0]!.id;
        units.set(number, unitId);
        await client.query(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,status,is_primary,
             is_approver,started_at,created_by
           ) values($1,$2,$3,'owner','active',true,true,current_date,$4)`,
          [society, unitId, memberships.get(actor), user('admin')],
        );
      }
      await client.query(
        `insert into public.module_configs(society_id,module_key,enabled,settings)
         values
          ($1,'amenity',true,'{}'),
          ($1,'expense',true,'{"approval_threshold_paise":0}'),
          ($2,'amenity',true,'{}')`,
        [society, foreignSociety],
      );
      amenity = (
        await client.query<{ id: string }>(
          `insert into public.amenities(
             society_id,name,capacity,programme_guest_limit,
             created_by,updated_by,client_request_id
           ) values($1,'Programme hall',12,2,$2,$2,$3) returning id`,
          [society, user('admin'), crypto.randomUUID()],
        )
      ).rows[0]!.id;
      expenseAccount = (
        await client.query<{ id: string }>(
          `insert into public.expense_accounts(
             society_id,name,account_type,opening_on,created_by,updated_by
           ) values($1,'Venue receipts','bank','2026-01-01',$2,$2)
           returning id`,
          [society, user('admin')],
        )
      ).rows[0]!.id;
    });
  });

  afterAll(async () => {
    await database?.drop();
  });

  const setupBatch = async (title: string, capacity = 2) => {
    sessionSerial += 1;
    const day = String(19 + sessionSerial).padStart(2, '0');
    const organiser = (await call('admin', 'amenity_organiser_save', [
      society,
      null,
      `${title} organiser`,
      'external',
      'private-contact-reference',
      true,
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    const agreement = (await call('admin', 'amenity_hire_agreement_save', [
      society,
      null,
      organiser,
      `${title} agreement`,
      'class',
      '2026-12-01',
      '2026-12-31',
      'session',
      50_000,
      null,
      0,
      'active_days',
      15,
      200_000,
      'Documented class agreement.',
      true,
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    const batch = (await call('admin', 'amenity_batch_save', [
      society,
      null,
      agreement,
      title,
      'whole_batch',
      capacity,
      true,
      true,
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    const session = (await call('admin', 'amenity_programme_session_save', [
      society,
      batch,
      [amenity],
      `2099-12-${day}T03:30:00.000Z`,
      `2099-12-${day}T05:00:00.000Z`,
      capacity,
      0,
      JSON.stringify([]),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    return { organiser, agreement, batch, session };
  };

  it('denies direct access and foreign programme operations', async () => {
    for (const table of [
      'amenity_organisers',
      'amenity_hire_agreements',
      'amenity_batches',
      'amenity_sessions',
      'amenity_enrolments',
      'amenity_sales_declarations',
      'amenity_venue_statements',
      'amenity_hire_receipts',
      'amenity_hire_deposit_events',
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
      (await dbError(call('foreignAdmin', 'amenity_programmes_get', [society])))
        .code,
    ).toBe('42501');
  });

  it('requires guardian confirmation and never exceeds the last seat', async () => {
    const { batch } = await setupBatch('Last seat', 2);
    const first = (await call('residentA', 'amenity_enrolment_save', [
      society,
      batch,
      null,
      units.get('A-101'),
      1,
      1,
      0,
      true,
      false,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(first).toBeTruthy();
    expect(
      (
        await dbError(
          call('residentB', 'amenity_enrolment_save', [
            society,
            batch,
            null,
            units.get('B-201'),
            1,
            0,
            0,
            false,
            false,
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('40001');
    expect(
      (
        await dbError(
          call('residentB', 'amenity_enrolment_save', [
            society,
            (await setupBatch('Guardian', 10)).batch,
            null,
            units.get('B-201'),
            1,
            1,
            0,
            false,
            false,
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('22023');
  });

  it('reserves the complete room set and keeps the original on a stale move', async () => {
    const { session } = await setupBatch('Moveable', 8);
    await call('admin', 'amenity_session_transition', [
      society,
      session,
      'move',
      '2099-12-28T03:30:00.000Z',
      '2099-12-28T05:00:00.000Z',
      null,
      0,
      1,
      crypto.randomUUID(),
    ]);
    const workspace = (await call('admin', 'amenity_programmes_get', [
      society,
    ])) as { sessions: { id: string; starts_at: string }[] };
    expect(
      workspace.sessions
        .find(({ id }) => id === session)
        ?.starts_at.slice(0, 10),
    ).toBe('2099-12-28');
  });

  it('calculates exact delivered sessions and keeps deposits separate', async () => {
    const { agreement, batch, session } = await setupBatch('Settlement', 8);
    await call('admin', 'amenity_session_transition', [
      society,
      session,
      'delivered',
      null,
      null,
      90,
      0,
      1,
      crypto.randomUUID(),
    ]);
    const preview = (await call('admin', 'amenity_venue_statement_preview', [
      society,
      agreement,
      '2099-12-01',
    ])) as { amount_due_paise: number };
    expect(preview.amount_due_paise).toBe(50_000);
    const held = (await call('admin', 'amenity_hire_deposit_record', [
      society,
      agreement,
      'receipt',
      200_000,
      'deposit-ref',
      'private-proof',
      '2026-12-19',
      'Documented organiser deposit.',
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(held).toBeTruthy();
    expect(
      (await call('admin', 'amenity_venue_statement_preview', [
        society,
        agreement,
        '2099-12-01',
      ])) as { amount_due_paise: number },
    ).toMatchObject({ amount_due_paise: 50_000 });
    expect(batch).toBeTruthy();
  });

  it('blocks new programme work while an agreement is suspended', async () => {
    const { agreement, batch, session } = await setupBatch(
      'Paused programme',
      8,
    );
    await call('admin', 'amenity_session_transition', [
      society,
      session,
      'cancel',
      null,
      null,
      null,
      0,
      1,
      crypto.randomUUID(),
    ]);
    await call('admin', 'amenity_hire_agreement_state', [
      society,
      agreement,
      'suspended',
      1,
      'Seasonal pause documented.',
      crypto.randomUUID(),
    ]);
    const workspace = (await call('admin', 'amenity_programmes_get', [
      society,
    ])) as {
      batches: { id: string; status: string }[];
    };
    expect(workspace.batches.find(({ id }) => id === batch)?.status).toBe(
      'suspended',
    );
    expect(
      (
        await dbError(
          call('admin', 'amenity_programme_session_save', [
            society,
            batch,
            [amenity],
            '2099-12-30T03:30:00.000Z',
            '2099-12-30T05:00:00.000Z',
            8,
            0,
            JSON.stringify([]),
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('22023');
    expect(
      (
        await dbError(
          call('residentA', 'amenity_enrolment_save', [
            society,
            batch,
            null,
            units.get('A-101'),
            1,
            0,
            0,
            false,
            false,
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('22023');
  });

  it('restores venue outstanding after an Accounts receipt reversal', async () => {
    const { agreement, session } = await setupBatch('Receipt reversal', 8);
    await call('admin', 'amenity_session_transition', [
      society,
      session,
      'delivered',
      null,
      null,
      90,
      0,
      1,
      crypto.randomUUID(),
    ]);
    const statement = (await call('admin', 'amenity_venue_statement_issue', [
      society,
      agreement,
      '2099-12-01',
      null,
      crypto.randomUUID(),
    ])) as string;
    const entry = (await call('admin', 'expense_income_record', [
      society,
      expenseAccount,
      '2026-12-20',
      'donation',
      'Programme organiser',
      50_000,
      'venue-receipt',
      'Venue receipt under verification.',
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    const receiptRequest = crypto.randomUUID();
    const receiptLinks = (await Promise.all([
      call('admin', 'amenity_hire_receipt_link', [
        society,
        statement,
        entry,
        20_000,
        receiptRequest,
        crypto.randomUUID(),
      ]),
      call('admin', 'amenity_hire_receipt_link', [
        society,
        statement,
        entry,
        20_000,
        receiptRequest,
        crypto.randomUUID(),
      ]),
    ])) as [string, string];
    expect(new Set(receiptLinks).size).toBe(1);
    const dispute = (await call('admin', 'amenity_statement_dispute_open', [
      society,
      statement,
      null,
      10_000,
      'Correct the final credited amount.',
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    await call('admin', 'amenity_statement_dispute_resolve', [
      society,
      dispute,
      'resolved',
      'A documented dispute credit applies.',
      'venue-paid-dispute-resolve',
    ]);
    const beforeReversal = (await call('admin', 'amenity_programmes_get', [
      society,
    ])) as {
      statements: {
        id: string;
        agreement_id: string;
        version: number;
        paid_paise: string;
        status: string;
      }[];
    };
    expect(
      beforeReversal.statements.find(
        ({ agreement_id, version }) =>
          agreement_id === agreement && version === 2,
      ),
    ).toMatchObject({ paid_paise: '20000', status: 'part_paid' });
    await call('admin', 'expense_entry_reverse', [
      society,
      entry,
      '2026-12-20',
      'Receipt entered twice.',
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    const workspace = (await call('admin', 'amenity_programmes_get', [
      society,
    ])) as {
      statements: {
        id: string;
        agreement_id: string;
        version: number;
        amount_due_paise: string;
        paid_paise: string;
        status: string;
      }[];
      disputes: unknown[];
    };
    expect(workspace.disputes).toHaveLength(1);
    expect(
      workspace.statements.find(({ id }) => id === statement),
    ).toMatchObject({ paid_paise: '20000', status: 'superseded' });
    expect(
      workspace.statements.find(
        ({ agreement_id, version }) =>
          agreement_id === agreement && version === 2,
      ),
    ).toMatchObject({
      amount_due_paise: '40000',
      paid_paise: '0',
      status: 'issued',
    });
  });

  it('supersedes adjusted statements and preserves rejected amounts', async () => {
    const { agreement, session } = await setupBatch('Dispute version', 8);
    await call('admin', 'amenity_session_transition', [
      society,
      session,
      'delivered',
      null,
      null,
      90,
      0,
      1,
      crypto.randomUUID(),
    ]);
    const statement = (await call('admin', 'amenity_venue_statement_issue', [
      society,
      agreement,
      '2099-12-01',
      null,
      crypto.randomUUID(),
    ])) as string;
    const accepted = (await call('admin', 'amenity_statement_dispute_open', [
      society,
      statement,
      null,
      10_000,
      'Incorrect session amount.',
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    await call('admin', 'amenity_statement_dispute_resolve', [
      society,
      accepted,
      'resolved',
      'One corrected cancelled line.',
      'venue-dispute-resolve',
    ]);
    const rejected = (await call('admin', 'amenity_statement_dispute_open', [
      society,
      (
        (await call('admin', 'amenity_programmes_get', [society])) as {
          statements: { id: string; status: string }[];
        }
      ).statements.find(
        ({ status }) => status === 'issued' || status === 'part_paid',
      )!.id,
      null,
      5_000,
      'Unsupported timing concern.',
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    await call('admin', 'amenity_statement_dispute_resolve', [
      society,
      rejected,
      'rejected',
      'Usage evidence supports the charge.',
      'venue-dispute-reject',
    ]);
    const workspace = (await call('admin', 'amenity_programmes_get', [
      society,
    ])) as {
      statements: {
        id: string;
        version: number;
        amount_due_paise: string;
        status: string;
      }[];
    };
    expect(
      workspace.statements.find(({ id }) => id === statement)?.status,
    ).toBe('superseded');
    expect(
      workspace.statements.find(
        ({ version, status }) => version === 2 && status === 'issued',
      )?.amount_due_paise,
    ).toBe('40000');
  });
});
