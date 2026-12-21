// Verify cheque reports never become payments until actual bank credit.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

describe.skipIf(!hasDatabase)('database cheques', () => {
  let database: TestDatabase;
  let societyId: string;
  let unitId: string;
  let adminId: string;
  let residentId: string;
  let chequeId: string;
  let version: number;

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      adminId = await newAuthUser(client, 'cheque-admin@example.test');
      residentId = await newAuthUser(client, 'cheque-resident@example.test');
      for (const [id, name] of [
        [adminId, 'Cheque Admin'],
        [residentId, 'Cheque Resident'],
      ]) {
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, $3)`,
          [id, `${name.toLowerCase().replace(' ', '-')}@example.test`, name],
        );
      }
      societyId = (
        await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('Cheque Society', $1) returning id`,
          [adminId],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.module_configs (society_id, module_key, enabled, settings)
         values ($1, 'core', true, '{}'),
                ($1, 'billing', true,
                 '{"due_day_of_month": 31, "grace_days": 2}'::jsonb)`,
        [societyId],
      );
      const membership = (
        await client.query<{ id: string }>(
          `insert into public.memberships (society_id, user_id, roles, status)
           values ($1, $2, ARRAY['resident']::text[], 'active') returning id`,
          [societyId, residentId],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.memberships (society_id, user_id, roles, status)
         values ($1, $2, ARRAY['admin']::text[], 'active')`,
        [societyId, adminId],
      );
      unitId = (
        await client.query<{ id: string }>(
          `insert into public.units (society_id, number, created_by, updated_by)
           values ($1, 'CHQ-1', $2, $2) returning id`,
          [societyId, adminId],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.unit_occupants
          (society_id, unit_id, membership_id, relationship, is_primary, status, created_by)
         values ($1, $2, $3, 'owner', true, 'active', $4)`,
        [societyId, unitId, membership, adminId],
      );
      const bill = (
        await client.query<{ id: string }>(
          `insert into public.billing_bills
            (society_id, unit_id, kind, title, period_start, due_date, total_paise, created_by)
           values ($1, $2, 'regular', 'Cheque bill',
             date_trunc('month', current_date),
             (date_trunc('month', current_date) + interval '1 month - 1 day')::date,
             100000, $3) returning id`,
          [societyId, unitId, adminId],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.billing_ledger_entries
          (society_id, unit_id, kind, direction, amount_paise, bill_id, created_by)
         select society_id, unit_id, 'bill', 'debit', total_paise, id, created_by
         from public.billing_bills where id = $1`,
        [bill],
      );
    });
    const reported = await database.asRole(
      'authenticated',
      { sub: residentId },
      (client) =>
        client.query<{ cheque: { id: string; version: number } }>(
          `select public.billing_cheque_report(
            $1, $2, 100000, '123456', current_date, gen_random_uuid(), 'cheque-report'
          ) as cheque`,
          [societyId, unitId],
        ),
      { commit: true },
    );
    chequeId = reported.rows[0]!.cheque.id;
    version = reported.rows[0]!.cheque.version;
  });

  afterAll(async () => database?.drop());

  it('protects dues without credit, then clears once at the actual bank date', async () => {
    const received = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query<{ cheque: { version: number } }>(
          `select public.billing_cheque_receive(
            $1, $2, $3, 100000, '123456', current_date, current_date,
            $4, gen_random_uuid(), 'cheque-receive'
          ) as cheque`,
          [societyId, chequeId, unitId, version],
        ),
      { commit: true },
    );
    version = received.rows[0]!.cheque.version;
    const before = await database.asSuperuser((client) =>
      client.query<{ payments: string; protected: string }>(
        `select
          (select count(*) from public.billing_payments where unit_id = $1) as payments,
          (select coalesce(sum(protected_paise), 0)
           from public.billing_cheque_coverage where cheque_id = $2) as protected`,
        [unitId, chequeId],
      ),
    );
    expect(before.rows[0]).toEqual({ payments: '0', protected: '100000' });

    const deposit = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query<{ result: { cheque: { version: number } } }>(
          `select public.billing_cheque_record_deposit(
            $1, $2, current_date, null, $3, gen_random_uuid(), 'cheque-deposit'
          ) as result`,
          [societyId, chequeId, version],
        ),
      { commit: true },
    );
    version = deposit.rows[0]!.result.cheque.version;
    const cleared = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query<{ result: Record<string, unknown> }>(
          `select public.billing_cheque_clear(
            $1, $2, current_date, 'bank-statement-7', $3,
            gen_random_uuid(), 'cheque-clear'
          ) as result`,
          [societyId, chequeId, version],
        ),
      { commit: true },
    );
    expect(cleared.rows[0]?.result).toHaveProperty('payment');
    const state = await database.asSuperuser((client) =>
      client.query<{ state: string; paid: string }>(
        `select cheque.state, bill.paid_paise as paid
         from public.billing_cheques cheque
         join public.billing_bills bill
           on bill.society_id = cheque.society_id and bill.unit_id = cheque.unit_id
         where cheque.id = $1`,
        [chequeId],
      ),
    );
    expect(state.rows[0]).toEqual({ state: 'cleared', paid: '100000' });
  });

  it('keeps a proven payer return separate and confirms one open adjustment', async () => {
    const billId = await database.asSuperuser(async (client) => {
      await client.query(
        `update public.module_configs
         set settings = settings || '{"late_fee":{"type":"flat","value":1000}}'::jsonb
         where society_id = $1 and module_key = 'billing'`,
        [societyId],
      );
      return (
        await client.query<{ id: string }>(
          `insert into public.billing_bills
            (society_id, unit_id, kind, title, period_start, due_date, total_paise, created_by)
           values ($1, $2, 'regular', 'Returned cheque bill',
             date_trunc('month', current_date), current_date, 50000, $3)
           returning id`,
          [societyId, unitId, adminId],
        )
      ).rows[0]!.id;
    });
    const report = await database.asRole(
      'authenticated',
      { sub: residentId },
      (client) =>
        client.query<{ cheque: { id: string; version: number } }>(
          `select public.billing_cheque_report(
            $1, $2, 50000, '987654', current_date, gen_random_uuid(), 'return-report'
          ) as cheque`,
          [societyId, unitId],
        ),
      { commit: true },
    );
    let returned = report.rows[0]!.cheque;
    returned = (
      await database.asRole(
        'authenticated',
        { sub: adminId },
        (client) =>
          client.query<{ cheque: { id: string; version: number } }>(
            `select public.billing_cheque_receive(
              $1, $2, $3, 50000, '987654', current_date, current_date,
              $4, gen_random_uuid(), 'return-receive'
            ) as cheque`,
            [societyId, returned.id, unitId, returned.version],
          ),
        { commit: true },
      )
    ).rows[0]!.cheque;
    returned = (
      await database.asRole(
        'authenticated',
        { sub: adminId },
        (client) =>
          client.query<{ result: { cheque: { id: string; version: number } } }>(
            `select public.billing_cheque_record_deposit(
              $1, $2, current_date, null, $3, gen_random_uuid(), 'return-deposit'
            ) as result`,
            [societyId, returned.id, returned.version],
          ),
        { commit: true },
      )
    ).rows[0]!.result.cheque;
    returned = (
      await database.asRole(
        'authenticated',
        { sub: adminId },
        (client) =>
          client.query<{ cheque: { id: string; version: number } }>(
            `select public.billing_cheque_review_return(
              $1, $2, current_date, 'Insufficient funds', '01',
              'BANK-RETURN-1', 'payer', 'Original payer failure.',
              'bank-memo-9', $3, gen_random_uuid(), 'return-review'
            ) as cheque`,
            [societyId, returned.id, returned.version],
          ),
        { commit: true },
      )
    ).rows[0]!.cheque;
    const preview = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query<{
          preview: {
            charges: Array<{
              bill_id: string;
              missed_amount_paise: number;
              uncertain: boolean;
            }>;
          };
        }>(
          'select public.billing_cheque_preview_missed_charges($1, $2) as preview',
          [societyId, returned.id],
        ),
    );
    const charge = preview.rows[0]!.preview.charges.find(
      (item) => item.bill_id === billId,
    )!;
    expect(charge).toMatchObject({
      missed_amount_paise: 1000,
      uncertain: false,
    });
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.billing_cheque_confirm_missed_charge(
            $1, $2, $3, 1000,
            date_trunc('month', current_date)::date,
            'bank-memo-9', gen_random_uuid(), 'confirm-missed-charge'
          )`,
          [societyId, returned.id, billId],
        ),
      { commit: true },
    );
    const applied = await database.asSuperuser((client) =>
      client.query<{ reviews: string }>(
        `select count(*) as reviews from public.billing_charge_reviews
         where cheque_id = $1 and state = 'applied'`,
        [returned.id],
      ),
    );
    expect(applied.rows[0]?.reviews).toBe('1');
  });
});
