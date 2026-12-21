// Verify read-only payment trace evidence and permission boundaries.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

describe.skipIf(!hasDatabase)('database payment trace', () => {
  let database: TestDatabase;
  let societyId: string;
  let paymentId: string;
  let users: Record<'admin' | 'committee' | 'resident' | 'guard', string>;

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      users = {} as typeof users;
      for (const role of Object.keys({
        admin: 1,
        committee: 1,
        resident: 1,
        guard: 1,
      }) as (keyof typeof users)[]) {
        const id = await newAuthUser(
          client,
          `payment-trace-${role}@example.test`,
        );
        users[role] = id;
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, $3)`,
          [id, `payment-trace-${role}@example.test`, role],
        );
      }
      societyId = (
        await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('Payment Trace Society', $1) returning id`,
          [users.admin],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.module_configs (society_id, module_key, enabled, settings)
         values ($1, 'core', true, '{}'), ($1, 'billing', true, '{}')`,
        [societyId],
      );
      const unitId = (
        await client.query<{ id: string }>(
          `insert into public.units (society_id, number, created_by, updated_by)
           values ($1, 'TRACE-1', $2, $2) returning id`,
          [societyId, users.admin],
        )
      ).rows[0]!.id;
      for (const role of Object.keys(users) as (keyof typeof users)[]) {
        const membershipId = (
          await client.query<{ id: string }>(
            `insert into public.memberships (society_id, user_id, roles, status)
             values ($1, $2, ARRAY[$3]::text[], 'active') returning id`,
            [societyId, users[role], role],
          )
        ).rows[0]!.id;
        if (role === 'resident') {
          await client.query(
            `insert into public.unit_occupants
              (society_id, unit_id, membership_id, relationship, is_primary, status, created_by)
             values ($1, $2, $3, 'owner', true, 'active', $4)`,
            [societyId, unitId, membershipId, users.admin],
          );
        }
      }
      const billId = (
        await client.query<{ id: string }>(
          `insert into public.billing_bills
             (society_id, unit_id, kind, title, period_start, due_date, total_paise, created_by)
           values ($1, $2, 'regular', 'Trace bill', date_trunc('month', current_date),
             current_date + 10, 10000, $3) returning id`,
          [societyId, unitId, users.admin],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.billing_bill_lines
          (society_id, bill_id, unit_id, period_start, description, amount_paise, created_by)
         select $1, $2, unit_id, period_start, 'Trace bill', 10000, $3
         from public.billing_bills where id = $2`,
        [societyId, billId, users.admin],
      );
      await client.query(
        `insert into public.billing_ledger_entries
          (society_id, unit_id, kind, direction, amount_paise, bill_id, created_by)
         select society_id, unit_id, 'bill', 'debit', total_paise, id, $2
         from public.billing_bills where id = $1`,
        [billId, users.admin],
      );
    });
    paymentId = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{ payment: { id: string } }>(
            `select public.billing_payment_record(
              $1, (select id from public.units where society_id = $1),
              5000, 'cash', null, current_date, gen_random_uuid(), 'trace-payment'
            ) as payment`,
            [societyId],
          )
        ).rows[0]!.payment.id,
      { commit: true },
    );
  });

  afterAll(async () => database?.drop());

  it('returns allocations and unresolved evidence without writing', async () => {
    const before = await database.asSuperuser((client) =>
      client.query(
        `select count(*) from public.billing_ledger_entries
         where society_id = $1`,
        [societyId],
      ),
    );
    for (const role of ['admin', 'committee'] as const) {
      const trace = await database.asRole(
        'authenticated',
        { sub: users[role] },
        (client) =>
          client.query<{ trace: Record<string, unknown> }>(
            'select public.billing_payment_trace($1, $2) as trace',
            [societyId, paymentId],
          ),
      );
      expect(trace.rows[0]?.trace).toMatchObject({
        payment_id: paymentId,
        allocated_paise: 5000,
        unused_credit_paise: 0,
        unresolved: [],
        book_access: 'unavailable',
      });
    }
    const after = await database.asSuperuser((client) =>
      client.query(
        `select count(*) from public.billing_ledger_entries
         where society_id = $1`,
        [societyId],
      ),
    );
    expect(after.rows[0]).toEqual(before.rows[0]);
  });

  it('denies guard trace access', async () => {
    expect(
      (
        await dbError(
          database.asRole('authenticated', { sub: users.guard }, (client) =>
            client.query('select public.billing_payment_trace($1, $2)', [
              societyId,
              paymentId,
            ]),
          ),
        )
      ).code,
    ).toBe('42501');
  });
});
