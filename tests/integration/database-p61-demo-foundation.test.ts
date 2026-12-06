// Verify P61 demo labels, reserved accounts, exclusions and reset protection.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database P61 demo foundation', () => {
  it('protects demo labels and keeps reserved accounts inside demo societies', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asDeployment(async (client) => {
        const normalUser = await newAuthUser(client, 'p61-normal@example.test');
        const demoUser = await newAuthUser(
          client,
          'p61-resident@demo.homeish.invalid',
        );
        for (const [id, email] of [
          [normalUser, 'p61-normal@example.test'],
          [demoUser, 'p61-resident@demo.homeish.invalid'],
        ] as const) {
          await client.query(
            `insert into public.profiles (id, email, full_name)
             values ($1, $2, $3)`,
            [id, email, 'P61 fixture'],
          );
        }

        const realSocietyId = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('P61 Real Society', $1) returning id`,
            [normalUser],
          )
        ).rows[0]!.id;

        const demoSocietyId = (
          await client.query<{ id: string }>(
            `select private.demo_seed_create_society(
               'P61 Demo Society',
               'p61-demo-society',
               'P61 Demo Road',
               'Bangalore',
               $1,
               'individual',
               'pick_name'
             ) as id`,
            [normalUser],
          )
        ).rows[0]!.id;

        return { demoSocietyId, demoUser, normalUser, realSocietyId };
      });

      expect(
        (
          await dbError(
            database.asDeployment((client) =>
              client.query(
                `insert into public.societies (name, created_by, is_demo)
                 values ('Unowned demo label', $1, true)`,
                [fixture.normalUser],
              ),
            ),
          )
        ).code,
      ).toBe('42501');

      expect(
        (
          await dbError(
            database.asDeployment(async (client) => {
              await client.query(
                'update public.societies set is_demo = false where id = $1',
                [fixture.demoSocietyId],
              );
            }),
          )
        ).code,
      ).toBe('55000');

      expect(
        (
          await dbError(
            database.asDeployment(async (client) => {
              await client.query(
                `insert into public.memberships
                   (society_id, user_id, roles, status)
                 values ($1, $2, ARRAY['resident']::text[], 'active')`,
                [fixture.realSocietyId, fixture.demoUser],
              );
            }),
          )
        ).code,
      ).toBe('23514');

      expect(
        (
          await dbError(
            database.asDeployment(async (client) => {
              await client.query(
                `insert into public.memberships
                   (society_id, user_id, roles, status)
                 values ($1, $2, ARRAY['resident']::text[], 'active')`,
                [fixture.demoSocietyId, fixture.normalUser],
              );
            }),
          )
        ).code,
      ).toBe('23514');

      await database.asDeployment((client) =>
        client.query(
          `insert into public.memberships
             (society_id, user_id, roles, status)
           values ($1, $2, ARRAY['resident']::text[], 'active')`,
          [fixture.demoSocietyId, fixture.demoUser],
        ),
      );

      expect(
        (
          await dbError(
            database.asDeployment(async (client) => {
              await client.query(
                'update public.profiles set email = $2 where id = $1',
                [fixture.demoUser, 'changed@example.test'],
              );
            }),
          )
        ).code,
      ).toBe('42501');

      const settings = await database.asSuperuser((client) =>
        client.query<{
          singleton: boolean;
          scheduleEnabled: boolean;
          weekdays: number[];
          authenticatedRead: boolean;
          serviceInsert: boolean;
        }>(`
          select
            id as singleton,
            schedule_enabled as "scheduleEnabled",
            schedule_weekdays as weekdays,
            has_table_privilege('authenticated', 'public.demo_settings', 'SELECT')
              as "authenticatedRead",
            has_table_privilege('service_role', 'public.demo_settings', 'INSERT')
              as "serviceInsert"
          from public.demo_settings
        `),
      );
      expect(settings.rows[0]).toMatchObject({
        singleton: true,
        scheduleEnabled: true,
        weekdays: [1],
        authenticatedRead: false,
        serviceInsert: false,
      });
    } finally {
      await database.drop();
    }
  });

  it('excludes demo societies from jobs and developer usage', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asDeployment(async (client) => {
        const developerId = await newAuthUser(
          client,
          'p61-developer@example.test',
        );
        const realId = await newAuthUser(client, 'p61-real@example.test');
        const demoId = await newAuthUser(
          client,
          'p61-demo@demo.homeish.invalid',
        );
        for (const [id, email] of [
          [developerId, 'p61-developer@example.test'],
          [realId, 'p61-real@example.test'],
          [demoId, 'p61-demo@demo.homeish.invalid'],
        ] as const) {
          await client.query(
            `insert into public.profiles (id, email, full_name)
             values ($1, $2, $3)`,
            [id, email, 'P61 usage fixture'],
          );
        }

        const realSocietyId = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('Real usage society', $1) returning id`,
            [realId],
          )
        ).rows[0]!.id;
        const demoSocietyId = (
          await client.query<{ id: string }>(
            `select private.demo_seed_create_society(
               'Demo usage society',
               'p61-demo-usage',
               'P61 Demo Road',
               'Pune',
               $1,
               'shared',
               'pick_name'
             ) as id`,
            [demoId],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.memberships
             (society_id, user_id, roles, status)
           values
             ($1, $3, ARRAY['admin']::text[], 'active'),
             ($2, $4, ARRAY['admin']::text[], 'active')`,
          [realSocietyId, demoSocietyId, realId, demoId],
        );
        await client.query(
          'insert into public.developers (user_id) values ($1)',
          [developerId],
        );
        const sessionId = (
          await client.query<{ id: string }>(
            'insert into auth.sessions (user_id) values ($1) returning id',
            [developerId],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into private.developer_mfa_sessions
             (session_id, user_id, session_expires_at, mfa_verified_at)
           values ($1, $2, now() + interval '1 hour', now())`,
          [sessionId, developerId],
        );
        return {
          demoSocietyId,
          developerId,
          realSocietyId,
          sessionId,
        };
      });

      const discovered = await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query<{ id: string }>('select * from daily_job_societies()'),
      );
      expect(discovered.rows.map((row) => row.id)).toEqual([
        fixture.realSocietyId,
      ]);

      const health = await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query<{ summary: Record<string, unknown> }>(
            'select public.daily_job_health_summary() as summary',
          ),
      );
      expect(health.rows[0]!.summary).toMatchObject({
        missingTaskCount: 6,
      });

      const usage = await database.asRole(
        'authenticated',
        {
          aal: 'aal2',
          session_id: fixture.sessionId,
          sub: fixture.developerId,
        },
        (client) =>
          client.query<{ rows: Array<Record<string, unknown>> }>(
            'select public.developer_usage_overview_get() as rows',
          ),
      );
      expect(usage.rows[0]!.rows).toEqual([
        expect.objectContaining({ societyId: fixture.realSocietyId }),
      ]);
      expect(
        (usage.rows[0]!.rows as Array<Record<string, unknown>>).some(
          (row) => row.societyId === fixture.demoSocietyId,
        ),
      ).toBe(false);
    } finally {
      await database.drop();
    }
  });

  it('allows reset deletes only for demo rows inside the privileged context', async () => {
    const database = await createTestDatabase();
    try {
      await database.asDeployment(async (client) => {
        const ownerId = await newAuthUser(client, 'p61-owner@example.test');
        const demoOwnerId = await newAuthUser(
          client,
          'p61-owner@demo.homeish.invalid',
        );
        for (const [id, email] of [
          [ownerId, 'p61-owner@example.test'],
          [demoOwnerId, 'p61-owner@demo.homeish.invalid'],
        ] as const) {
          await client.query(
            `insert into public.profiles (id, email, full_name)
             values ($1, $2, $3)`,
            [id, email, 'P61 append-only fixture'],
          );
        }
        const realSocietyId = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('Append-only real', $1) returning id`,
            [ownerId],
          )
        ).rows[0]!.id;
        const demoSocietyId = (
          await client.query<{ id: string }>(
            `select private.demo_seed_create_society(
               'Append-only demo',
               'p61-append-only-demo',
               'P61 Demo Road',
               'Bangalore',
               $1,
               'individual',
               'pick_name'
             ) as id`,
            [demoOwnerId],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.audit_logs (society_id, action, entity_type)
           values
             ($1, 'real.audit', 'test'),
             ($2, 'demo.audit', 'test')`,
          [realSocietyId, demoSocietyId],
        );
        return { demoSocietyId, realSocietyId };
      });

      const denied = await dbError(
        database.asDeployment((client) =>
          client.query(
            "delete from public.audit_logs where action = 'demo.audit'",
          ),
        ),
      );
      expect(denied.code).toBe('55000');

      expect(
        (
          await dbError(
            database.asRole(
              'service_role',
              { role: 'service_role' },
              (client) =>
                client.query("select private.demo_operation_begin('reset')"),
            ),
          )
        ).code,
      ).toBe('42501');

      await database.asDeployment(async (client) => {
        await client.query(
          `create or replace function pg_temp.p61_delete_demo_audit()
           returns void
           language plpgsql
           security definer
           set search_path = ''
           as $function$
           begin
             perform private.demo_operation_begin('reset');
             delete from public.audit_logs
             where action = 'demo.audit';
             perform private.demo_operation_end('reset');
           end;
           $function$`,
        );
        await client.query('select pg_temp.p61_delete_demo_audit()');
      });

      const realDelete = await dbError(
        database.asDeployment(async (client) => {
          await client.query('begin');
          await client.query("select private.demo_operation_begin('reset')");
          await client.query(
            "delete from public.audit_logs where action = 'real.audit'",
          );
        }),
      );
      expect(realDelete.code).toBe('55000');

      const remaining = await database.asSuperuser((client) =>
        client.query<{ action: string }>(
          'select action from public.audit_logs order by action',
        ),
      );
      expect(remaining.rows.map((row) => row.action)).toEqual(['real.audit']);
    } finally {
      await database.drop();
    }
  });

  it('applies the reset exception to independent history guards but never truncates', async () => {
    const database = await createTestDatabase();
    try {
      await database.asDeployment(async (client) => {
        const ownerId = await newAuthUser(client, 'p61-guards@example.test');
        const demoOwnerId = await newAuthUser(
          client,
          'p61-guard-demo@demo.homeish.invalid',
        );
        for (const [id, email] of [
          [ownerId, 'p61-guards@example.test'],
          [demoOwnerId, 'p61-guard-demo@demo.homeish.invalid'],
        ] as const) {
          await client.query(
            `insert into public.profiles (id, email, full_name)
             values ($1, $2, $3)`,
            [id, email, 'P61 history guard fixture'],
          );
        }
        const realSocietyId = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('Guard test real', $1) returning id`,
            [ownerId],
          )
        ).rows[0]!.id;
        const demoSocietyId = (
          await client.query<{ id: string }>(
            `select private.demo_seed_create_society(
               'Guard test demo',
               'p61-guard-test-demo',
               'P61 Demo Road',
               'Pune',
               $1,
               'individual',
               'pick_name'
             ) as id`,
            [demoOwnerId],
          )
        ).rows[0]!.id;
        const guards = [
          'reject_billing_history_mutation',
          'billing_payment_mutation_guard',
          'housekeeping_reject_history_mutation',
          'amenity_booking_immutable',
          'expense_entries_guard',
          'poll_vote_guard',
          'poll_config_child_guard',
          'poll_frozen_child_guard',
          'meeting_guard',
          'meeting_plan_child_guard',
          'meeting_invited_guard',
          'meeting_minutes_guard',
          'event_guard',
          'event_audience_guard',
          'event_rsvp_guard',
          'billing_payment_plan_bill_guard',
          'expense_control_append_only_guard',
          'poll_election_append_only',
          'document_case_cleanup_guard',
          'expense_vouchers_guard',
          'expense_statement_items_guard',
          'expense_cash_counts_guard',
          'expense_report_record_guard',
          'unit_handover_no_delete',
        ] as const;

        await client.query('begin');
        for (const [index, guard] of guards.entries()) {
          const tableName = `p61_guard_${index}`;
          await client.query(`
            create temporary table ${tableName} (
              society_id uuid,
              status text,
              vote_id uuid,
              meeting_id uuid,
              event_id uuid
            );
            insert into ${tableName} (society_id, status)
            values
              ('${realSocietyId}'::uuid, 'held'),
              ('${demoSocietyId}'::uuid, 'held');
            create trigger guard_delete
              before update or delete on ${tableName}
              for each row execute function private.${guard}();
          `);

          await client.query(`savepoint denied_${index}`);
          let deniedCode: string | undefined;
          try {
            await client.query(
              `delete from ${tableName} where society_id = $1`,
              [demoSocietyId],
            );
          } catch (error) {
            deniedCode = (error as { code?: string }).code;
          }
          await client.query(`rollback to savepoint denied_${index}`);
          expect(deniedCode).toBeDefined();
        }

        await client.query("select private.demo_operation_begin('reset')");
        for (const index of guards.keys()) {
          await client.query(
            `delete from p61_guard_${index} where society_id = $1`,
            [demoSocietyId],
          );
        }
        await client.query("select private.demo_operation_end('reset')");

        const remaining = await client.query<{ societyCount: number }>(
          `select count(*)::integer as "societyCount"
           from p61_guard_0
           where society_id = $1`,
          [realSocietyId],
        );
        expect(remaining.rows[0]?.societyCount).toBe(1);

        await client.query(`
          create temporary table p61_truncate_guard (
            society_id uuid
          );
          insert into p61_truncate_guard values ('${demoSocietyId}'::uuid);
          create trigger p61_truncate_guard_reject
            before truncate on p61_truncate_guard
            for each statement execute function private.reject_append_only_mutation();
        `);
        await client.query("select private.demo_operation_begin('reset')");
        await client.query('savepoint truncate_denied');
        let truncateCode: string | undefined;
        try {
          await client.query('truncate table p61_truncate_guard');
        } catch (error) {
          truncateCode = (error as { code?: string }).code;
        }
        await client.query('rollback to savepoint truncate_denied');
        await client.query("select private.demo_operation_end('reset')");
        expect(truncateCode).toBe('55000');
        await client.query('commit');
      });
    } finally {
      await database.drop();
    }
  });
});
