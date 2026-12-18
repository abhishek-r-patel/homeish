// Verify P78C close explanations, year review invalidation and resident withdrawal.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database close reviews', () => {
  it('freezes a reviewed part-year and withdraws it when a month reopens', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const admin = await newAuthUser(client, 'p78-close-admin@example.test');
        await client.query(
          'insert into public.profiles(id,email,full_name) values($1,$2,$3)',
          [admin, 'p78-close-admin@example.test', 'P78 Close Admin'],
        );
        const society = (
          await client.query<{ id: string }>(
            'insert into public.societies(name,created_by) values($1,$2) returning id',
            ['P78 Close Society', admin],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.memberships(society_id,user_id,roles,status)
           values($1,$2,ARRAY['admin'],'active')`,
          [society, admin],
        );
        await client.query(
          `insert into public.module_configs(society_id,module_key,enabled,settings)
           values
             ($1,'core',true,'{}'),
             ($1,'expense',true,'{"budget_resident_summary":true}')`,
          [society],
        );
        await client.query(
          `insert into public.expense_accounts(
             society_id,name,account_type,opening_balance_paise,opening_on,created_by
           ) values($1,'P78 Bank','bank',11800000,'2026-11-01',$2)`,
          [society, admin],
        );
        return { admin, society };
      });
      const checks = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        async (client) =>
          (
            await client.query<{ checks: Record<string, unknown> }>(
              'select public.expense_close_checks($1,$2) as checks',
              [fixture.society, '2026-11-01'],
            )
          ).rows[0]!.checks,
      );
      expect(checks).toMatchObject({
        month_closed: false,
        exceptions: [expect.objectContaining({ code: 'account_unavailable' })],
      });
      const monthReview = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        async (client) =>
          (
            await client.query<{ id: string }>(
              `select public.expense_close_review_create(
                 $1,$2,'{"general":"Statement evidence arrives after the bank cutoff."}',
                 $3,'p78-month'
               ) as id`,
              [fixture.society, '2026-11-01', crypto.randomUUID()],
            )
          ).rows[0]!.id,
        { commit: true },
      );
      expect(monthReview).toMatch(/^[a-f0-9-]{36}$/);
      const yearReview = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        async (client) =>
          (
            await client.query<{ id: string }>(
              `select public.expense_year_review_create(
                 $1,'2026-04-01',
                 '{"year":"Part-year starts with the account opening; later bank evidence is tracked separately."}',
                 $2,'p78-year'
               ) as id`,
              [fixture.society, crypto.randomUUID()],
            )
          ).rows[0]!.id,
        { commit: true },
      );
      const history = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        async (client) =>
          (
            await client.query<{ history: Record<string, unknown>[] }>(
              'select public.expense_close_review_history($1,null) as history',
              [fixture.society],
            )
          ).rows[0]!.history,
      );
      expect(history).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: yearReview,
            review_kind: 'year',
            status: 'reviewed_with_exceptions',
            frozen_inputs: expect.objectContaining({
              part_year: true,
              resident_totals: {
                receipts_paise: 0,
                spending_paise: 0,
                net_movement_paise: 0,
              },
            }),
          }),
        ]),
      );

      await database.asSuperuser(async (client) => {
        await client.query(
          `insert into public.expense_budgets(
             society_id,financial_year,status,approved_body,approved_on,
             approved_by,approved_at,client_request_id,created_by,updated_by
           ) values($1,2026,'approved','committee','2026-04-15',$2,now(),$3,$2,$2)`,
          [fixture.society, fixture.admin, crypto.randomUUID()],
        );
      });
      const release = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        async (client) =>
          (
            await client.query<{ id: string }>(
              `select public.expense_review_publish(
                 $1,$2,1,$3,'p78-publish'
               ) as id`,
              [fixture.society, yearReview, crypto.randomUUID()],
            )
          ).rows[0]!.id,
        { commit: true },
      );
      expect(release).toMatch(/^[a-f0-9-]{36}$/);
      await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query(
            `select public.expense_month_reopen(
               $1,'2026-11-01','Later evidence needs review','p78-reopen'
             )`,
            [fixture.society],
          ),
        { commit: true },
      );
      const state = await database.asSuperuser((client) =>
        client.query(
          `select review.invalidated_at, release.withdrawn_at,
             release.withdrawal_reason
           from public.expense_close_reviews review
           cross join public.expense_review_releases release
           where review.society_id=$1 and review.id=$2
             and release.society_id=$1 and release.id=$3`,
          [fixture.society, yearReview, release],
        ),
      );
      expect(state.rows[0]).toMatchObject({
        withdrawal_reason: expect.stringContaining('invalidated'),
      });
      expect(state.rows[0]!.invalidated_at).not.toBeNull();
      expect(state.rows[0]!.withdrawn_at).not.toBeNull();
      expect(
        await dbError(
          database.asRole('authenticated', { sub: fixture.admin }, (client) =>
            client.query(
              'select * from public.expense_close_reviews where society_id=$1',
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
