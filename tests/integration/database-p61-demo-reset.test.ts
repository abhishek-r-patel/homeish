// Verify P61 reset atomicity, demo-only deletion and session/audit behaviour.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';
import { applyPreparedResetWithClient } from '../../scripts/demo-reset-postgres.mjs';

describe.skipIf(!hasDatabase)('database P61 demo reset', () => {
  it('orders tenant tables child-first and excludes views', async () => {
    const database = await createTestDatabase();
    try {
      const tables = await database.asSuperuser(async (client) => {
        await client.query(`
          create table public.p61_reset_order_parent (
            society_id uuid not null,
            id uuid not null,
            primary key (society_id, id)
          );
          create table public.p61_reset_order_child (
            society_id uuid not null,
            id uuid not null,
            parent_id uuid not null,
            primary key (society_id, id),
            foreign key (society_id, parent_id)
              references public.p61_reset_order_parent (society_id, id)
          );
          create view public.p61_reset_order_view as
            select society_id from public.p61_reset_order_parent;
        `);
        const result = await client.query<{ tableName: string }>(
          `select table_name as "tableName"
           from private.demo_reset_table_order()`,
        );
        return result.rows.map((row) => row.tableName);
      });

      expect(tables.indexOf('p61_reset_order_child')).toBeGreaterThanOrEqual(0);
      expect(tables.indexOf('p61_reset_order_parent')).toBeGreaterThanOrEqual(
        0,
      );
      expect(tables.indexOf('p61_reset_order_child')).toBeLessThan(
        tables.indexOf('p61_reset_order_parent'),
      );
      expect(tables).not.toContain('p61_reset_order_view');
    } finally {
      await database.drop();
    }
  });

  it('requires the uploaded brief before replacing the demo and keeps it on the normal download path', async () => {
    const database = await createTestDatabase();
    try {
      const asService = (sql: string, args: string[]) =>
        database.asRole(
          'service_role',
          { role: 'service_role' },
          (client) =>
            client.query<{ result: { batchId: string; path: string } }>(
              sql,
              args,
            ),
          { commit: true },
        );

      await asService('select public.demo_seed_apply($1, $2)', [
        '2026-11-25',
        'document-legacy-seed',
      ]);
      const before = await database.asSuperuser((client) =>
        client.query<{ id: string }>(
          `select id from public.societies where slug = 'green-meadows'`,
        ),
      );
      const trace = 'document-prepared-reset';
      await asService('select public.demo_reset_lock_acquire($1)', [trace]);
      const prepared = await asService(
        'select public.demo_document_prepare($1) as result',
        [trace],
      );
      const { batchId, path } = prepared.rows[0]!.result;
      const readPending = () =>
        asService('select public.demo_file_cleanup_pending() as result', []);
      const apply = () =>
        asService('select public.demo_apply_prepared($1, $2, $3, true)', [
          '2026-12-02',
          trace,
          batchId,
        ]);
      await expect(apply()).rejects.toMatchObject({ code: '55000' });
      expect((await readPending()).rows[0]?.result).toEqual([]);
      const afterFailure = await database.asSuperuser((client) =>
        client.query<{ id: string }>(
          `select id from public.societies where slug = 'green-meadows'`,
        ),
      );
      expect(afterFailure.rows).toEqual(before.rows);

      await database.asSuperuser((client) =>
        client.query(
          `insert into storage.objects (bucket_id, name, metadata)
           values ('document-files', $1, '{"mimetype":"application/pdf","size":792}')`,
          [path],
        ),
      );
      expect((await readPending()).rows[0]?.result).toEqual([]);
      const directApply = () =>
        database.asSuperuser((client) =>
          applyPreparedResetWithClient(
            client,
            { resetDay: '2026-12-02', requestTrace: trace },
            batchId,
            async () => false,
          ),
        );
      await directApply();
      const {
        rows: [version],
      } = await database.asSuperuser((client) =>
        client.query<{
          id: string;
          societyId: string;
          path: string;
          size: number;
        }>(
          `select version.id, version.society_id as "societyId", version.path,
                  version.size_bytes as size
           from public.document_versions version
           join public.documents document on document.id = version.document_id
           where document.title =
             'Committee brief: lift modernisation tender, Towers A and B'`,
        ),
      );
      expect(version).toMatchObject({ path, size: 792 });
      expect(version!.societyId).not.toBe(before.rows[0]!.id);
      const pending = await database.asSuperuser((client) =>
        client.query<{ path: string }>(
          `select path from private.demo_reset_file_cleanup where bucket_id = 'document-files'`,
        ),
      );
      expect(pending.rows).toEqual([]);

      const {
        rows: [roles],
      } = await database.asSuperuser((client) =>
        client.query<{ admin: string; committee: string; resident: string }>(
          `select
             (select id from public.profiles where email = 'admin.green-meadows@demo.homeish.invalid') as admin,
             (select id from public.profiles where email = 'committee-1.green-meadows@demo.homeish.invalid') as committee,
             (select id from public.profiles where email = 'resident-owner.green-meadows@demo.homeish.invalid') as resident`,
        ),
      );
      const download = (userId: string) =>
        database.asRole(
          'authenticated',
          { sub: userId, role: 'authenticated' },
          async (client) => {
            await client.query(
              'select public.document_download_issue($1, $2, $3)',
              [version!.societyId, version!.id, 'seeded-brief-download'],
            );
            return client.query(
              `select name from storage.objects where bucket_id = 'document-files' and name = $1`,
              [path],
            );
          },
        );
      const committeeRead = await download(roles!.committee);
      expect(committeeRead.rows).toEqual([{ name: path }]);
      expect((await download(roles!.admin)).rows).toEqual([{ name: path }]);
      await expect(download(roles!.resident)).rejects.toMatchObject({
        code: 'P0002',
      });
    } finally {
      await database.drop();
    }
  });

  it('retires an expired upload before cleanup sees it and attaches only the fresh file on initial seed', async () => {
    const database = await createTestDatabase();
    try {
      const trace = 'document-prepared-seed';
      const asService = (sql: string, args: string[] = []) =>
        database.asRole(
          'service_role',
          { role: 'service_role' },
          (client) =>
            client.query<{ result: { batchId: string; path: string } }>(
              sql,
              args,
            ),
          { commit: true },
        );
      await asService('select public.demo_reset_lock_acquire($1)', [trace]);
      const prepare = async () =>
        (
          await asService('select public.demo_document_prepare($1) as result', [
            trace,
          ])
        ).rows[0]!.result;
      const abandoned = await prepare();
      const staged = await prepare();
      await database.asSuperuser(async (client) => {
        await client.query(
          `insert into storage.objects (bucket_id, name, metadata) values
           ('document-files', $1, '{"mimetype":"application/pdf","size":792}'),
           ('document-files', $2, '{"mimetype":"application/pdf","size":792}')`,
          [abandoned.path, staged.path],
        );
        await client.query(
          `update private.demo_reset_file_cleanup
           set created_at = clock_timestamp() - interval '16 minutes' where batch_id = $1`,
          [abandoned.batchId],
        );
      });
      expect(
        (await asService('select public.demo_file_cleanup_pending() as result'))
          .rows[0]?.result,
      ).toEqual([{ ...abandoned, bucket: 'document-files' }]);
      const seed = (batchId: string) =>
        asService('select public.demo_apply_prepared($1, $2, $3, false)', [
          '2026-12-02',
          trace,
          batchId,
        ]);
      await expect(seed(abandoned.batchId)).rejects.toMatchObject({
        code: '55000',
      });
      await seed(staged.batchId);
      const briefs = await database.asSuperuser((client) =>
        client.query(
          `select version.path from public.document_versions version
           join public.documents document on document.id = version.document_id
           where document.title =
             'Committee brief: lift modernisation tender, Towers A and B'`,
        ),
      );
      expect(briefs.rows).toEqual([{ path: staged.path }]);
    } finally {
      await database.drop();
    }
  });

  it('replaces demo data but preserves non-demo rows, sessions and a platform audit', async () => {
    const database = await createTestDatabase();
    try {
      await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query('select public.demo_seed_apply($1, $2)', [
            '2026-11-25',
            'p61-reset-seed',
          ]),
        { commit: true },
      );
      const fixture = await database.asSuperuser(async (client) => {
        const realOwner = await newAuthUser(
          client,
          'p61-reset-real@example.test',
        );
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, $3)`,
          [realOwner, 'p61-reset-real@example.test', 'P61 Real Owner'],
        );
        const realSociety = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('Reset Real Society', $1) returning id`,
            [realOwner],
          )
        ).rows[0]!.id;
        const oldDemo = (
          await client.query<{
            id: string;
            adminId: string;
          }>(`
            select society.id, profile.id as "adminId"
            from public.societies as society
            join public.profiles as profile
              on profile.id = society.created_by
            where society.is_demo
            order by society.slug
            limit 1
          `)
        ).rows[0]!;
        const oldDemoSession = (
          await client.query<{ id: string }>(
            'insert into auth.sessions (user_id) values ($1) returning id',
            [oldDemo.adminId],
          )
        ).rows[0]!.id;
        const pointId = (
          await client.query<{ id: string }>(
            `insert into public.service_request_inspection_points (
               society_id, name, sort_order, active, created_by, updated_by
             ) values ($1, 'Demo inspection', 1, true, $2, $2)
             returning id`,
            [oldDemo.id, oldDemo.adminId],
          )
        ).rows[0]!.id;
        const checkId = (
          await client.query<{ id: string }>(
            `insert into public.service_request_round_checks (
               society_id, point_id, check_date, result, note,
               checked_by, client_request_id
             ) values (
               $1, $2, (now() at time zone 'Asia/Kolkata')::date,
               'issue', 'Demo inspection issue', $3, gen_random_uuid()
             ) returning id`,
            [oldDemo.id, pointId, oldDemo.adminId],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.service_request_rechecks (
             society_id, issue_id, sequence, result, due_at
           )
           select society_id, id, 1, 'pending', now() + interval '1 day'
           from public.service_request_round_issues
           where society_id = $1 and root_check_id = $2`,
          [oldDemo.id, checkId],
        );
        const realSession = (
          await client.query<{ id: string }>(
            'insert into auth.sessions (user_id) values ($1) returning id',
            [realOwner],
          )
        ).rows[0]!.id;
        const unrelatedReserved = await newAuthUser(
          client,
          'unrelated@demo.homeish.invalid',
        );
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, $3)`,
          [
            unrelatedReserved,
            'unrelated@demo.homeish.invalid',
            'Unrelated Reserved Account',
          ],
        );
        return {
          oldDemoAdmin: oldDemo.adminId,
          oldDemoSession,
          oldDemoSociety: oldDemo.id,
          realOwner,
          realSession,
          realSociety,
          unrelatedReserved,
        };
      });

      const reset = await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query<{ result: Record<string, unknown> }>(
            'select public.demo_reset_apply($1, $2) as result',
            ['2026-12-02', 'p61-reset-first'],
          ),
        { commit: true },
      );
      expect(reset.rows[0]!.result).toMatchObject({
        resetDay: '2026-12-02',
        result: 'pending_file_cleanup',
      });

      const after = await database.asSuperuser((client) =>
        client.query<{
          demoSocieties: number;
          demoFlats: number;
          oldDemoAdmin: number;
          oldDemoSession: number;
          oldDemoSociety: number;
          platformAudit: number;
          realSession: number;
          realSociety: number;
          unrelatedReserved: number;
        }>(
          `
          select
            (select count(*) from public.societies where is_demo)::integer
              as "demoSocieties",
            (select count(*) from public.units as unit
              join public.societies as society on society.id = unit.society_id
              where society.is_demo)::integer as "demoFlats",
            (select count(*) from public.profiles where id = $1)::integer
              as "oldDemoAdmin",
            (select count(*) from auth.sessions where id = $2)::integer
              as "oldDemoSession",
            (select count(*) from public.societies where id = $3)::integer
              as "oldDemoSociety",
            (select count(*) from public.audit_logs
              where action = 'demo.reset.database' and society_id is null
                and request_id = 'p61-reset-first')::integer
              as "platformAudit",
            (select count(*) from auth.sessions where id = $4)::integer
              as "realSession",
            (select count(*) from public.societies where id = $5)::integer
              as "realSociety",
            (select count(*) from public.profiles where id = $6)::integer
              as "unrelatedReserved"
        `,
          [
            fixture.oldDemoAdmin,
            fixture.oldDemoSession,
            fixture.oldDemoSociety,
            fixture.realSession,
            fixture.realSociety,
            fixture.unrelatedReserved,
          ],
        ),
      );
      expect(after.rows[0]).toEqual({
        demoSocieties: 2,
        demoFlats: 120,
        oldDemoAdmin: 0,
        oldDemoSession: 0,
        oldDemoSociety: 0,
        platformAudit: 1,
        realSession: 1,
        realSociety: 1,
        unrelatedReserved: 1,
      });

      const pendingCleanup = await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query<{ rows: Array<Record<string, unknown>> }>(
            'select public.demo_file_cleanup_pending() as rows',
          ),
      );
      expect(pendingCleanup.rows[0]!.rows).toEqual([]);

      const repeat = await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query('select public.demo_reset_apply($1, $2) as result', [
            '2026-12-02',
            'p61-reset-repeat',
          ]),
        { commit: true },
      );
      expect(repeat.rows[0]?.result).toMatchObject({
        result: 'pending_file_cleanup',
      });
      const repeatedCounts = await database.asSuperuser((client) =>
        client.query<{ flats: number; societies: number }>(`
          select
            (select count(*) from public.societies where is_demo)::integer
              as societies,
            (select count(*) from public.units as unit
              join public.societies as society on society.id = unit.society_id
              where society.is_demo)::integer as flats
        `),
      );
      expect(repeatedCounts.rows[0]).toEqual({ societies: 2, flats: 120 });
    } finally {
      await database.drop();
    }
  });

  it('stops before deletion when a demo society is contaminated', async () => {
    const database = await createTestDatabase();
    try {
      await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query('select public.demo_seed_apply($1, $2)', [
            '2026-12-03',
            'p61-reset-unsafe-seed',
          ]),
        { commit: true },
      );
      const oldId = await database.asSuperuser(async (client) => {
        const foreignUser = await newAuthUser(
          client,
          'p61-reset-foreign@example.test',
        );
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, $3)`,
          [foreignUser, 'p61-reset-foreign@example.test', 'P61 Foreign User'],
        );
        const demoSociety = (
          await client.query<{ id: string }>(
            `select id from public.societies
             where is_demo order by name limit 1`,
          )
        ).rows[0]!.id;
        await client.query(
          'alter table public.memberships disable trigger memberships_guard_demo_account',
        );
        await client.query(
          `insert into public.memberships
             (society_id, user_id, roles, status)
           values ($1, $2, ARRAY['resident']::text[], 'active')`,
          [demoSociety, foreignUser],
        );
        await client.query(
          'alter table public.memberships enable trigger memberships_guard_demo_account',
        );
        return demoSociety;
      });

      const failure = await dbError(
        database.asRole(
          'service_role',
          { role: 'service_role' },
          (client) =>
            client.query('select public.demo_reset_apply($1, $2)', [
              '2026-12-10',
              'p61-reset-unsafe',
            ]),
          { commit: true },
        ),
      );
      expect(failure.code).toBe('23514');

      const remains = await database.asSuperuser((client) =>
        client.query<{ count: number }>(
          'select count(*)::integer from public.societies where id = $1',
          [oldId],
        ),
      );
      expect(remains.rows[0]?.count).toBe(1);
    } finally {
      await database.drop();
    }
  });

  it('refuses a demo society with a non-reserved creator account', async () => {
    const database = await createTestDatabase();
    try {
      await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query('select public.demo_seed_apply($1, $2)', [
            '2026-12-02',
            'p61-reset-owner-seed',
          ]),
        { commit: true },
      );
      const creator = await database.asDeployment(async (client) => {
        const id = await newAuthUser(client, 'p61-reset-owner@example.test');
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, $3)`,
          [id, 'p61-reset-owner@example.test', 'P61 Real Creator'],
        );
        await client.query(
          `select private.demo_seed_create_society(
             'Unsafe Demo Creator',
             'unsafe-demo-creator',
             'Synthetic Road',
             'Pune',
             $1,
             'individual',
             'pick_name'
           )`,
          [id],
        );
        return id;
      });

      const failure = await dbError(
        database.asRole(
          'service_role',
          { role: 'service_role' },
          (client) =>
            client.query('select public.demo_reset_apply($1, $2)', [
              '2026-12-02',
              'p61-reset-owner-check',
            ]),
          { commit: true },
        ),
      );
      expect(failure.code).toBe('23514');

      const account = await database.asSuperuser((client) =>
        client.query<{ count: number }>(
          'select count(*)::integer from public.profiles where id = $1',
          [creator],
        ),
      );
      expect(account.rows[0]?.count).toBe(1);
    } finally {
      await database.drop();
    }
  });

  it('rolls back a failure raised after tenant deletion has started', async () => {
    const database = await createTestDatabase();
    try {
      await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query('select public.demo_seed_apply($1, $2)', [
            '2026-12-02',
            'p61-reset-rollback-seed',
          ]),
        { commit: true },
      );
      const before = await database.asSuperuser(async (client) => {
        const society = (
          await client.query<{ id: string }>(
            'select id from public.societies where is_demo order by name limit 1',
          )
        ).rows[0]!.id;
        await client.query(`
          create function public.p61_reset_failure_guard()
          returns trigger language plpgsql as $$
          begin
            raise exception 'Forced late demo reset failure.' using errcode = '55000';
          end;
          $$;
          create trigger p61_reset_failure_guard
            before delete on public.visitor_entries
            for each row execute function public.p61_reset_failure_guard();
        `);
        const sessionId = (
          await client.query<{ id: string }>(
            `
            insert into auth.sessions (user_id)
            select created_by from public.societies
            where id = $1 returning id
          `,
            [society],
          )
        ).rows[0]!.id;
        const visitors = await client.query<{ count: number }>(
          `select count(*)::integer as count
           from public.visitor_entries as entry
           join public.societies as society on society.id = entry.society_id
           where society.is_demo`,
        );
        return { sessionId, society, visitors: visitors.rows[0]!.count };
      });

      expect(
        (
          await dbError(
            database.asRole(
              'service_role',
              { role: 'service_role' },
              (client) =>
                client.query('select public.demo_reset_apply($1, $2)', [
                  '2026-12-02',
                  'p61-reset-rollback',
                ]),
              { commit: true },
            ),
          )
        ).code,
      ).toBe('55000');

      const after = await database.asSuperuser((client) =>
        client.query<{ flats: number; session: number; visitors: number }>(
          `select
             (select count(*)::integer from public.units as unit
               join public.societies as society on society.id = unit.society_id
               where society.is_demo) as flats,
             (select count(*)::integer from auth.sessions where id = $1)
               as session,
             (select count(*)::integer from public.visitor_entries
               where society_id in (
                 select id from public.societies where is_demo
               )) as visitors`,
          [before.sessionId],
        ),
      );
      expect(after.rows[0]).toEqual({
        flats: 120,
        session: 1,
        visitors: before.visitors,
      });
    } finally {
      await database.drop();
    }
  });
});
