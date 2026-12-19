// Verify P78A local statement selections, replay protection and tenant isolation.
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database statement imports', () => {
  it('confirms one reviewed CSV selection atomically and rejects source replay', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const users = new Map<string, string>();
        for (const role of ['admin', 'committee']) {
          const id = await newAuthUser(
            client,
            `p78-import-${role}@example.test`,
          );
          await client.query(
            'insert into public.profiles(id,email,full_name) values($1,$2,$3)',
            [id, `p78-import-${role}@example.test`, `P78 ${role}`],
          );
          users.set(role, id);
        }
        const society = (
          await client.query<{ id: string }>(
            `insert into public.societies(name,created_by)
               values('P78 Import Society',$1) returning id`,
            [users.get('admin')],
          )
        ).rows[0]!.id;
        for (const role of ['admin', 'committee'])
          await client.query(
            `insert into public.memberships(society_id,user_id,roles,status)
               values($1,$2,$3,'active')`,
            [society, users.get(role), [role]],
          );
        await client.query(
          `insert into public.module_configs(society_id,module_key,enabled,settings)
             values($1,'core',true,'{}'),($1,'expense',true,'{}')`,
          [society],
        );
        const account = (
          await client.query<{ id: string }>(
            `insert into public.expense_accounts(
                 society_id,name,account_type,opening_balance_paise,opening_on,created_by
               ) values($1,'P78 Bank','bank',11800000,'2026-04-01',$2) returning id`,
            [society, users.get('admin')],
          )
        ).rows[0]!.id;
        return { society, account, users };
      });
      const admin = fixture.users.get('admin')!;
      const committee = fixture.users.get('committee')!;
      const mapping = {
        dateColumn: 'Date',
        dateFormat: 'dmy',
        amountMode: 'debit_credit',
        debitColumn: 'Debit',
        creditColumn: 'Credit',
        balanceColumn: 'Balance',
        hasHeader: true,
      };
      const layoutRequest = crypto.randomUUID();
      const layout = await database.asRole(
        'authenticated',
        { sub: admin },
        async (client) =>
          (
            await client.query<{ id: string }>(
              `select public.expense_statement_layout_save(
                   $1,$2,'Synthetic CSV','csv',$3::jsonb,$4,'p78-layout'
                 ) as id`,
              [fixture.society, fixture.account, mapping, layoutRequest],
            )
          ).rows[0]!.id,
        { commit: true },
      );
      expect(
        await dbError(
          database.asRole('authenticated', { sub: committee }, (client) =>
            client.query(
              `select public.expense_statement_layout_save(
                   $1,$2,'Denied','csv',$3::jsonb,$4,'p78-denied'
                 )`,
              [fixture.society, fixture.account, mapping, crypto.randomUUID()],
            ),
          ),
        ),
      ).toMatchObject({ code: '42501' });

      const fileFingerprint = 'a'.repeat(64);
      const rows = Array.from({ length: 98 }, (_, index) => ({
        statement_date: `2026-11-${String((index % 28) + 1).padStart(2, '0')}`,
        reference: `UTR-${index + 1}`,
        party: 'Synthetic payer',
        direction: index % 2 ? 'out' : 'in',
        amount_paise: 100 + index,
        source_page: 0,
        source_row: index + 1,
        running_balance_paise: 11800000 + index,
        row_fingerprint: createHash('sha256')
          .update(`row-${index}`)
          .digest('hex'),
        verified_transaction_id: `verified-${index}`,
        duplicate_reason: null,
      }));
      const requestId = crypto.randomUUID();
      const confirm = async (retryId: string, selected = rows) =>
        database.asRole(
          'authenticated',
          { sub: admin },
          async (client) =>
            (
              await client.query<{ result: Record<string, unknown> }>(
                `select public.expense_statement_rows_confirm(
                     $1,$2,$3,$4,'csv',
                     '{"page_count":0,"source_row_count":100,
                       "opening_balance_paise":null,"credit_control_paise":null,
                       "debit_control_paise":null,"closing_balance_paise":null}',
                     $5::jsonb,2,1000,2000,$6,'p78-import'
                   ) as result`,
                [
                  fixture.society,
                  fixture.account,
                  layout,
                  fileFingerprint,
                  JSON.stringify(selected),
                  retryId,
                ],
              )
            ).rows[0]!.result,
          { commit: true },
        );
      const result = await confirm(requestId);
      expect(result).toMatchObject({
        selected_row_count: 98,
        excluded_row_count: 2,
        replayed: false,
      });
      expect(await confirm(requestId)).toMatchObject({ replayed: true });
      expect(
        await database.asSuperuser(async (client) => {
          const batch = await client.query(
            'select * from public.expense_statement_batches where society_id=$1',
            [fixture.society],
          );
          const items = await client.query(
            'select * from public.expense_statement_items where society_id=$1',
            [fixture.society],
          );
          return { batch: batch.rows[0], itemCount: items.rowCount };
        }),
      ).toMatchObject({
        batch: {
          selected_row_count: 98,
          excluded_row_count: 2,
          selected_in_paise: '7252',
        },
        itemCount: 98,
      });
      expect(
        await dbError(
          database.asRole('authenticated', { sub: admin }, (client) =>
            client.query(
              'select * from public.expense_statement_batches where society_id=$1',
              [fixture.society],
            ),
          ),
        ),
      ).toMatchObject({ code: '42501' });
      expect(
        await dbError(confirm(crypto.randomUUID(), [rows[0]!])),
      ).toMatchObject({ code: '23505' });
    } finally {
      // The disposable database runner owns pool cleanup.
    }
  });
});
