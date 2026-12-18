// Verify optional independent waiver approval and fresh balance checks.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

describe.skipIf(!hasDatabase)('database waiver review', () => {
  let database: TestDatabase;
  let societyId: string;
  let billId: string;
  let adminId: string;
  let committeeId: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      adminId = await newAuthUser(client, 'waiver-admin@example.test');
      committeeId = await newAuthUser(client, 'waiver-committee@example.test');
      for (const [id, role] of [
        [adminId, 'admin'],
        [committeeId, 'committee'],
      ]) {
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, $3)`,
          [id, `${role}@waiver.example.test`, role],
        );
      }
      societyId = (
        await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('Waiver Society', $1) returning id`,
          [adminId],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.module_configs (society_id, module_key, enabled, settings)
         values ($1, 'core', true, '{}'),
                ($1, 'billing', true, '{"waiver_committee_approval":true}'::jsonb)`,
        [societyId],
      );
      await client.query(
        `insert into public.memberships (society_id, user_id, roles, status)
         values ($1, $2, ARRAY['admin']::text[], 'active'),
                ($1, $3, ARRAY['committee']::text[], 'active')`,
        [societyId, adminId, committeeId],
      );
      const unit = (
        await client.query<{ id: string }>(
          `insert into public.units (society_id, number, created_by, updated_by)
           values ($1, 'W-1', $2, $2) returning id`,
          [societyId, adminId],
        )
      ).rows[0]!.id;
      billId = (
        await client.query<{ id: string }>(
          `insert into public.billing_bills
            (society_id, unit_id, kind, title, period_start, due_date, total_paise, created_by)
           values ($1, $2, 'fine', 'Waiver test', date_trunc('month', current_date),
             current_date, 5000, $3) returning id`,
          [societyId, unit, adminId],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.billing_ledger_entries
          (society_id, unit_id, kind, direction, amount_paise, bill_id, created_by)
         select society_id, unit_id, 'bill', 'debit', total_paise, id, created_by
         from public.billing_bills where id = $1`,
        [billId],
      );
    });
  });

  afterAll(async () => database?.drop());

  it('keeps a pending request until a different committee member decides it', async () => {
    const request = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query<{ request: { id: string; state: string; mode: string } }>(
          `select public.billing_waiver_request(
            $1, $2, 2000, 'Synthetic hardship adjustment.', false,
            5000, gen_random_uuid(), 'waiver-request'
          ) as request`,
          [societyId, billId],
        ),
      { commit: true },
    );
    expect(request.rows[0]?.request).toMatchObject({
      state: 'pending',
      mode: 'approval_required',
    });
    expect(
      (
        await dbError(
          database.asRole('authenticated', { sub: adminId }, (client) =>
            client.query(
              `select public.billing_bill_waive(
                $1, $2, 2000, 'bypass', false, 'waiver-bypass'
              )`,
              [societyId, billId],
            ),
          ),
        )
      ).code,
    ).toBe('23505');
    const decided = await database.asRole(
      'authenticated',
      { sub: committeeId },
      (client) =>
        client.query<{ request: { state: string } }>(
          `select public.billing_waiver_review(
            $1, $2, 'approve', '', gen_random_uuid(), 'waiver-review'
          ) as request`,
          [societyId, request.rows[0]!.request.id],
        ),
      { commit: true },
    );
    expect(decided.rows[0]?.request.state).toBe('approved');
    const bill = await database.asSuperuser((client) =>
      client.query<{ waived_paise: string }>(
        'select waived_paise from public.billing_bills where id = $1',
        [billId],
      ),
    );
    expect(bill.rows[0]?.waived_paise).toBe('2000');
  });
});
