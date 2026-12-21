// Verify linked reversals, replacement allocation and immutable originals.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runIntegrityChecks } from '../../scripts/integrity-check.mjs';
import {
  createTestDatabase,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

describe.skipIf(!hasDatabase)('database payment corrections', () => {
  let database: TestDatabase;
  let societyId: string;
  let adminId: string;
  let firstUnit: string;
  let secondUnit: string;
  let paymentId: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      adminId = await newAuthUser(
        client,
        'payment-correction-admin@example.test',
      );
      await client.query(
        `insert into public.profiles (id, email, full_name)
         values ($1, $2, 'Correction admin')`,
        [adminId, 'payment-correction-admin@example.test'],
      );
      societyId = (
        await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('Correction Society', $1) returning id`,
          [adminId],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.module_configs (society_id, module_key, enabled, settings)
         values ($1, 'core', true, '{}'), ($1, 'billing', true, '{}')`,
        [societyId],
      );
      await client.query(
        `insert into public.memberships (society_id, user_id, roles, status)
         values ($1, $2, ARRAY['admin']::text[], 'active')`,
        [societyId, adminId],
      );
      const units = await client.query<{ id: string }>(
        `insert into public.units (society_id, number, created_by, updated_by)
         select $1, number, $2, $2
         from (values ('C-1'), ('C-2')) candidate(number)
         order by number
         returning id`,
        [societyId, adminId],
      );
      firstUnit = units.rows[0]!.id;
      secondUnit = units.rows[1]!.id;
      for (const unitId of [firstUnit, secondUnit]) {
        const billId = (
          await client.query<{ id: string }>(
            `insert into public.billing_bills
               (society_id, unit_id, kind, title, period_start, due_date, total_paise, created_by)
             values ($1, $2, 'regular', 'Correction bill', date_trunc('month', current_date),
               current_date, 100000, $3) returning id`,
            [societyId, unitId, adminId],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.billing_bill_lines
             (society_id, bill_id, unit_id, period_start, description, amount_paise, created_by)
           select society_id, id, unit_id, period_start, title, total_paise, created_by
           from public.billing_bills where id = $1`,
          [billId],
        );
        await client.query(
          `insert into public.billing_ledger_entries
             (society_id, unit_id, kind, direction, amount_paise, bill_id, created_by)
           select society_id, unit_id, 'bill', 'debit', total_paise, id, created_by
           from public.billing_bills where id = $1`,
          [billId],
        );
      }
    });
    paymentId = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ payment: { id: string } }>(
            `select public.billing_payment_record(
              $1, $2, 100000, 'upi', 'UPI123456', current_date,
              gen_random_uuid(), 'correction-original'
            ) as payment`,
            [societyId, firstUnit],
          )
        ).rows[0]!.payment.id,
      { commit: true },
    );
  });

  afterAll(async () => database?.drop());

  it('moves the whole receipt to the evidenced unit exactly once', async () => {
    const preview = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query<{ preview: { preview_hash: string; blockers: string[] } }>(
          `select public.billing_payment_correction_preview(
             $1, $2, $3, 100000, current_date
           ) as preview`,
          [societyId, paymentId, secondUnit],
        ),
    );
    expect(preview.rows[0]?.preview.blockers).toEqual([]);
    const result = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query<{ result: { replacement_payment_id: string } }>(
          `select public.billing_payment_correct(
             $1, $2, $3, 100000, current_date,
             'The bank reference belongs to another flat.',
             'private-case-42', $4, gen_random_uuid(), 'correction-commit'
           ) as result`,
          [
            societyId,
            paymentId,
            secondUnit,
            preview.rows[0]!.preview.preview_hash,
          ],
        ),
      { commit: true },
    );
    const state = await database.asSuperuser(async (client) => {
      const original = (
        await client.query<{ amount_paise: string; paid_paise: string }>(
          `select payment.amount_paise, bill.paid_paise
           from public.billing_payments payment
           join public.billing_bills bill
             on bill.society_id = payment.society_id
            and bill.unit_id = payment.unit_id
           where payment.id = $1`,
          [paymentId],
        )
      ).rows[0]!;
      const replacement = (
        await client.query<{
          unit_id: string;
          amount_paise: string;
          paid_paise: string;
        }>(
          `select payment.unit_id, payment.amount_paise, bill.paid_paise
           from public.billing_payments payment
           join public.billing_bills bill
             on bill.society_id = payment.society_id
            and bill.unit_id = payment.unit_id
           where payment.id = $1`,
          [result.rows[0]!.result.replacement_payment_id],
        )
      ).rows[0]!;
      return { original, replacement };
    });
    expect(state.original).toMatchObject({
      amount_paise: '100000',
      paid_paise: '0',
    });
    expect(state.replacement).toMatchObject({
      unit_id: secondUnit,
      amount_paise: '100000',
      paid_paise: '100000',
    });
    const integrity = await database.asSuperuser(runIntegrityChecks);
    expect(
      integrity.find(({ name }) => name === 'unit-ledger-balance'),
    ).toEqual({ name: 'unit-ledger-balance', violations: 0 });
  });

  it('rejects a second or stale correction', async () => {
    const preview = await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query<{ preview: { blockers: string[] } }>(
          `select public.billing_payment_correction_preview(
            $1, $2, $3, 100000, current_date
          ) as preview`,
          [societyId, paymentId, secondUnit],
        ),
    );
    expect(preview.rows[0]!.preview.blockers).toContain('already_corrected');
  });
});
