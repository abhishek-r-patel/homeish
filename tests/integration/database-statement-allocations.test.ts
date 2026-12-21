// Verify P78B partial, grouped, undone and concurrent statement allocations.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database statement allocations', () => {
  it('keeps one remainder source and lets exactly one concurrent claim win', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const admin = await newAuthUser(
          client,
          'p78-allocation-admin@example.test',
        );
        await client.query(
          'insert into public.profiles(id,email,full_name) values($1,$2,$3)',
          [admin, 'p78-allocation-admin@example.test', 'P78 Allocation Admin'],
        );
        const society = (
          await client.query<{ id: string }>(
            'insert into public.societies(name,created_by) values($1,$2) returning id',
            ['P78 Allocation Society', admin],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.memberships(society_id,user_id,roles,status)
           values($1,$2,ARRAY['admin'],'active')`,
          [society, admin],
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
             ) values($1,'P78 Bank','bank',0,'2026-04-01',$2) returning id`,
            [society, admin],
          )
        ).rows[0]!.id;
        return { admin, society, account };
      });
      const item = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        async (client) =>
          (
            await client.query<{ id: string }>(
              `select public.expense_statement_item_record(
                 $1,$2,'2026-11-10','UTR-ALLOC','Synthetic payer',
                 'in',100000,$3,'p78-item'
               ) as id`,
              [fixture.society, fixture.account, crypto.randomUUID()],
            )
          ).rows[0]!.id,
        { commit: true },
      );
      const entry = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        async (client) =>
          (
            await client.query<{ id: string }>(
              `select public.expense_income_record(
                 $1,$2,'2026-11-10','other','Synthetic payer',
                 100000,'UTR-BOOK','P78 income',$3,'p78-entry'
               ) as id`,
              [fixture.society, fixture.account, crypto.randomUUID()],
            )
          ).rows[0]!.id,
        { commit: true },
      );
      const allocate = (amount: number, requestId = crypto.randomUUID()) =>
        database.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query(
              `select public.expense_statement_allocations_confirm(
                 $1,$2,$3::jsonb,$4,'p78-allocate'
               )`,
              [
                fixture.society,
                fixture.account,
                JSON.stringify([
                  {
                    statement_item_id: item,
                    book_entry_id: entry,
                    amount_paise: amount,
                  },
                ]),
                requestId,
              ],
            ),
          { commit: true },
        );
      await allocate(60000);
      await allocate(40000);
      const candidate = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        async (client) =>
          (
            await client.query<{ result: Record<string, unknown> }>(
              'select public.expense_statement_match_candidates($1,$2) as result',
              [fixture.society, fixture.account],
            )
          ).rows[0]!.result,
      );
      expect(candidate).toMatchObject({ items: [], entries: [] });
      const allocation = await database.asSuperuser(
        async (client) =>
          (
            await client.query<{ id: string }>(
              `select id from public.expense_statement_allocations
               where society_id=$1 and amount_paise=60000`,
              [fixture.society],
            )
          ).rows[0]!.id,
      );
      await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query(
            `select public.expense_statement_allocation_undo(
               $1,$2,'Duplicate evidence','p78-undo'
             )`,
            [fixture.society, allocation],
          ),
        { commit: true },
      );
      const attempts = await Promise.allSettled([
        allocate(60000),
        allocate(60000),
      ]);
      expect(
        attempts.filter((attempt) => attempt.status === 'fulfilled'),
      ).toHaveLength(1);
      expect(
        attempts
          .filter(
            (attempt): attempt is PromiseRejectedResult =>
              attempt.status === 'rejected',
          )
          .map((attempt) => (attempt.reason as { code?: string }).code),
      ).toContain('23514');
      expect(await dbError(allocate(1))).toMatchObject({ code: '23514' });
      const state = await database.asSuperuser((client) =>
        client.query(
          `select item.status, item.matched_entry_id,
             count(allocation.id) filter (where allocation.undone_at is null) as active_count,
             sum(allocation.amount_paise) filter (where allocation.undone_at is null) as active_amount
           from public.expense_statement_items item
           join public.expense_statement_allocations allocation
             on allocation.statement_item_id=item.id
           where item.society_id=$1 and item.id=$2
           group by item.id,item.status,item.matched_entry_id`,
          [fixture.society, item],
        ),
      );
      expect(state.rows[0]).toMatchObject({
        status: 'matched',
        active_count: '2',
        active_amount: '100000',
      });
      expect(
        await dbError(
          database.asRole('authenticated', { sub: fixture.admin }, (client) =>
            client.query(
              'select * from public.expense_statement_allocations where society_id=$1',
              [fixture.society],
            ),
          ),
        ),
      ).toMatchObject({ code: '42501' });
    } finally {
      // The disposable database runner owns pool cleanup.
    }
  });
});
