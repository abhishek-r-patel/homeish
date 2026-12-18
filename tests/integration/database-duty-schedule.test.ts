// Verify P69 Duty settings, eligibility, isolation and idempotent history.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('Core Duties schedule foundation', () => {
  it('keeps settings off by default and limits writes to administrators', async () => {
    const database = await createTestDatabase();
    try {
      const ids = await database.asSuperuser(async (client) => {
        const roles = ['admin', 'committee', 'supervisor', 'resident'] as const;
        const users: Record<(typeof roles)[number], string> = {} as never;
        for (const role of roles) {
          users[role] = await newAuthUser(client);
          await client.query(
            'insert into public.profiles (id, email, full_name) values ($1, $2, $3)',
            [users[role], `${role}@example.test`, `Test ${role}`],
          );
        }
        const society = await client.query<{ id: string }>(
          `insert into public.societies (name, created_by, gate_login_mode, guard_identification)
           values ('Duty Test', $1, 'individual', 'pin') returning id`,
          [users.admin],
        );
        const societyId = society.rows[0]!.id;
        const memberships = await client.query<{ id: string; user_id: string }>(
          `insert into public.memberships
             (society_id, user_id, roles, status, joined_at)
           values
             ($1, $2, array['admin']::text[], 'active', now()),
             ($1, $3, array['committee']::text[], 'active', now()),
             ($1, $4, array['hk_supervisor']::text[], 'active', now()),
             ($1, $5, array['resident']::text[], 'active', now())
           returning id, user_id`,
          [
            societyId,
            users.admin,
            users.committee,
            users.supervisor,
            users.resident,
          ],
        );
        return { societyId, users, memberships: memberships.rows };
      });

      const off = await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) =>
          client.query<{ duties_settings_get: unknown }>(
            'select public.duties_settings_get($1) as duties_settings_get',
            [ids.societyId],
          ),
      );
      expect(off.rows[0]?.duties_settings_get).toEqual({
        enabled: false,
        workweek: [1, 2, 3, 4, 5, 6],
        due_time: '17:00',
        shared_proof_view: false,
        version: 0,
      });

      const save = {
        text: `select public.duties_settings_save(
          $1, true, array[1,2,3,4,5,6]::smallint[], '18:30'::time,
          false, 0, $2
        ) as saved`,
        values: [ids.societyId, 'settings-first'],
      };
      const denied = await dbError(
        database.asRole(
          'authenticated',
          { sub: ids.users.resident },
          (client) => client.query(save.text, save.values),
        ),
      );
      expect(denied.code).toBe('42501');

      const saved = await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) => client.query<{ saved: unknown }>(save.text, save.values),
        { commit: true },
      );
      expect(saved.rows[0]?.saved).toMatchObject({
        enabled: true,
        due_time: '18:30',
        version: 1,
        replayed: false,
      });

      const replayed = await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) => client.query<{ saved: unknown }>(save.text, save.values),
        { commit: true },
      );
      expect(replayed.rows[0]?.saved).toMatchObject({
        version: 1,
        replayed: true,
      });
      const auditCount = await database.asSuperuser((client) =>
        client.query<{ count: number }>(
          `select count(*)::int as count
           from public.audit_logs
           where society_id = $1 and action = 'duties.settings.save'`,
          [ids.societyId],
        ),
      );
      expect(auditCount.rows[0]?.count).toBe(1);

      const committeeRead = await database.asRole(
        'authenticated',
        { sub: ids.users.committee },
        (client) =>
          client.query<{ settings: unknown }>(
            'select public.duties_settings_get($1) as settings',
            [ids.societyId],
          ),
      );
      expect(committeeRead.rows[0]?.settings).toMatchObject({
        enabled: true,
        version: 1,
      });

      const stale = await dbError(
        database.asRole('authenticated', { sub: ids.users.admin }, (client) =>
          client.query(
            `select public.duties_settings_save(
                $1, true, array[1,2,3,4,5]::smallint[], '17:00'::time,
                false, 0, $2
              )`,
            [ids.societyId, 'stale-settings'],
          ),
        ),
      );
      expect(stale.code).toBe('40001');

      const holiday = await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) =>
          client.query(
            `select public.duties_exception_save(
               $1, 'holiday', '2027-01-02', '2027-01-02',
               null, null, null, 'Local holiday', $2
             )`,
            [ids.societyId, '4f05ab7e-17d6-4d74-8a8b-3b37304c83f1'],
          ),
        { commit: true },
      );
      expect(holiday.rowCount).toBe(1);

      const preview = await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) =>
          client.query<{ preview: unknown }>(
            `select public.duties_preview($1, $2::jsonb) as preview`,
            [
              ids.societyId,
              JSON.stringify({
                kind: 'weekdays',
                startDate: '2027-01-01',
                endDate: '2027-01-31',
                weekdays: [6],
                dueTime: '09:00',
                holiday: 'later',
              }),
            ],
          ),
      );
      expect(preview.rows[0]?.preview).toEqual([
        {
          nominalDate: '2027-01-02',
          effectiveDate: '2027-01-04',
          shiftKey: 'default',
          dueTime: '09:00',
        },
        {
          nominalDate: '2027-01-09',
          effectiveDate: '2027-01-09',
          shiftKey: 'default',
          dueTime: '09:00',
        },
        {
          nominalDate: '2027-01-16',
          effectiveDate: '2027-01-16',
          shiftKey: 'default',
          dueTime: '09:00',
        },
        {
          nominalDate: '2027-01-23',
          effectiveDate: '2027-01-23',
          shiftKey: 'default',
          dueTime: '09:00',
        },
        {
          nominalDate: '2027-01-30',
          effectiveDate: '2027-01-30',
          shiftKey: 'default',
          dueTime: '09:00',
        },
      ]);

      const adminMembership = ids.memberships.find(
        (row) => row.user_id === ids.users.admin,
      )!;
      const reviewerMembership = ids.memberships.find(
        (row) => row.user_id === ids.users.committee,
      )!;
      const savedSeries = await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) =>
          client.query<{ saved: unknown }>(
            'select public.duties_series_save($1, $2::jsonb, 0, $3) as saved',
            [
              ids.societyId,
              JSON.stringify({
                id: null,
                title: 'Check the pump',
                location: null,
                instructions: 'Record the pump reading.',
                schedule: {
                  kind: 'weekdays',
                  startDate: '2027-01-01',
                  endDate: null,
                  weekdays: [1, 2, 3, 4, 5, 6],
                  dueTime: '09:00',
                  holiday: 'later',
                },
                worker: { kind: 'membership', id: adminMembership.id },
                backup: null,
                reviewerMembershipId: reviewerMembership.id,
                coverMode: 'manual',
                proofRule: 'none',
                reviewMode: 'review',
              }),
              '4f05ab7e-17d6-4d74-8a8b-3b37304c83f2',
            ],
          ),
        { commit: true },
      );
      expect(savedSeries.rows[0]?.saved).toMatchObject({
        revision: 1,
        replayed: false,
      });

      const dates = await database.asSuperuser((client) =>
        client.query<{ start_date: string; end_date: string }>(
          `select
             to_char(((now() at time zone 'Asia/Kolkata')::date + 1), 'YYYY-MM-DD') as start_date,
             to_char(((now() at time zone 'Asia/Kolkata')::date + 45), 'YYYY-MM-DD') as end_date`,
        ),
      );
      const liveDates = dates.rows[0]!;
      await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) =>
          client.query(
            'select public.duties_series_save($1, $2::jsonb, 0, $3)',
            [
              ids.societyId,
              JSON.stringify({
                id: null,
                title: 'Daily pump check',
                location: null,
                instructions: 'Record the pump reading.',
                schedule: {
                  kind: 'interval',
                  startDate: liveDates.start_date,
                  endDate: liveDates.end_date,
                  intervalDays: 1,
                  holiday: 'keep',
                },
                worker: { kind: 'membership', id: adminMembership.id },
                backup: null,
                reviewerMembershipId: reviewerMembership.id,
                coverMode: 'manual',
                proofRule: 'none',
                reviewMode: 'review',
              }),
              '4f05ab7e-17d6-4d74-8a8b-3b37304c83f3',
            ],
          ),
        { commit: true },
      );

      const generated = await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) =>
          client.query<{ result: { created: number } }>(
            'select public.duties_generate($1, 10) as result',
            [ids.societyId],
          ),
        { commit: true },
      );
      expect(generated.rows[0]?.result.created).toBeGreaterThanOrEqual(29);

      const repeated = await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) =>
          client.query<{ result: { created: number } }>(
            'select public.duties_generate($1, 10) as result',
            [ids.societyId],
          ),
        { commit: true },
      );
      expect(repeated.rows[0]?.result.created).toBe(0);

      const disabled = await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) =>
          client.query<{ result: { enabled: boolean } }>(
            `select public.duties_settings_save(
               $1, false, array[1,2,3,4,5,6]::smallint[], '18:30'::time,
               false, 1, $2
             ) as result`,
            [ids.societyId, 'settings-disable'],
          ),
        { commit: true },
      );
      expect(disabled.rows[0]?.result.enabled).toBe(false);
      const hidden = await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) =>
          client.query<{ rows: unknown[] }>(
            `select public.duties_list(
               $1, 'upcoming', current_date, current_date + 60, 100
             ) as rows`,
            [ids.societyId],
          ),
      );
      expect(hidden.rows[0]?.rows).toEqual([]);
      await database.asRole(
        'authenticated',
        { sub: ids.users.admin },
        (client) =>
          client.query(
            `select public.duties_settings_save(
               $1, true, array[1,2,3,4,5,6]::smallint[], '18:30'::time,
               false, 2, $2
             )`,
            [ids.societyId, 'settings-resume'],
          ),
        { commit: true },
      );
      const pause = await database.asSuperuser((client) =>
        client.query<{ active: boolean }>(
          `select active
           from public.duty_exceptions
           where society_id = $1 and kind = 'society_pause'
           order by created_at desc limit 1`,
          [ids.societyId],
        ),
      );
      expect(pause.rows[0]?.active).toBe(false);
    } finally {
      await database.drop();
    }
  });

  it('returns only active eligible worker identities and denies direct table reads', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const admin = await newAuthUser(client);
        const supervisor = await newAuthUser(client);
        const guard = await newAuthUser(client);
        const resident = await newAuthUser(client);
        for (const [id, role] of [
          [admin, 'Admin'],
          [supervisor, 'Supervisor'],
          [guard, 'Guard'],
          [resident, 'Resident'],
        ]) {
          await client.query(
            'insert into public.profiles (id, email, full_name) values ($1, $2, $3)',
            [id, `${id}@example.test`, role],
          );
        }
        const society = await client.query<{ id: string }>(
          `insert into public.societies (
             name, created_by, gate_login_mode, guard_identification
           ) values ('Eligible Test', $1, 'individual', 'pin') returning id`,
          [admin],
        );
        const societyId = society.rows[0]!.id;
        const memberships = await client.query<{ id: string; user_id: string }>(
          `insert into public.memberships
             (society_id, user_id, roles, status, joined_at)
           values
             ($1, $2, array['admin']::text[], 'active', now()),
             ($1, $3, array['hk_supervisor']::text[], 'active', now()),
             ($1, $4, array['guard']::text[], 'active', now()),
             ($1, $5, array['resident']::text[], 'active', now())
           returning id, user_id`,
          [societyId, admin, supervisor, guard, resident],
        );
        const guardMembership = memberships.rows.find(
          (row) => row.user_id === guard,
        )!;
        await client.query(
          `insert into public.guard_roster
             (society_id, name, membership_id, active, pin_hash, created_by)
           values ($1, 'Guard', $2, true, repeat('x', 60), $3)`,
          [societyId, guardMembership.id, admin],
        );
        return { societyId, admin, supervisor, guard };
      });

      const people = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query<{ people: Array<{ name: string; kind: string }> }>(
            'select public.duties_people($1) as people',
            [fixture.societyId],
          ),
      );
      expect(people.rows[0]?.people).toEqual([
        {
          id: expect.any(String),
          kind: 'membership',
          name: 'Admin',
          roles: ['admin'],
        },
        {
          id: expect.any(String),
          kind: 'membership',
          name: 'Guard',
          roles: ['guard'],
        },
        {
          id: expect.any(String),
          kind: 'membership',
          name: 'Supervisor',
          roles: ['hk_supervisor'],
        },
      ]);

      for (const table of [
        'duty_settings',
        'duty_series',
        'duty_occurrences',
        'duty_events',
      ]) {
        const direct = await dbError(
          database.asRole('authenticated', { sub: fixture.admin }, (client) =>
            client.query(`select * from public.${table}`),
          ),
        );
        expect(direct.code).toBe('42501');
      }
    } finally {
      await database.drop();
    }
  });

  it('continues a bounded rolling-generation run from its saved cursor', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const admin = await newAuthUser(client);
        const reviewer = await newAuthUser(client);
        for (const [id, label] of [
          [admin, 'Admin'],
          [reviewer, 'Reviewer'],
        ]) {
          await client.query(
            'insert into public.profiles (id, email, full_name) values ($1, $2, $3)',
            [id, `${id}@example.test`, label],
          );
        }
        const society = await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('Cursor Test', $1) returning id`,
          [admin],
        );
        const societyId = society.rows[0]!.id;
        const memberships = await client.query<{ id: string; user_id: string }>(
          `insert into public.memberships
             (society_id, user_id, roles, status, joined_at)
           values
             ($1, $2, array['admin']::text[], 'active', now()),
             ($1, $3, array['committee']::text[], 'active', now())
           returning id, user_id`,
          [societyId, admin, reviewer],
        );
        const workerMembership = memberships.rows.find(
          (row) => row.user_id === admin,
        )!.id;
        const reviewerMembership = memberships.rows.find(
          (row) => row.user_id === reviewer,
        )!.id;
        const dates = await client.query<{
          start_date: string;
          end_date: string;
        }>(
          `select
             to_char(((now() at time zone 'Asia/Kolkata')::date + 1), 'YYYY-MM-DD') as start_date,
             to_char(((now() at time zone 'Asia/Kolkata')::date + 30), 'YYYY-MM-DD') as end_date`,
        );
        await client.query(
          `insert into public.duty_settings (
             society_id, enabled, created_by, updated_by
           ) values ($1, true, $2, $2)`,
          [societyId, admin],
        );
        const shifts = Array.from({ length: 8 }, (_, index) => ({
          key: `shift-${index + 1}`,
          label: `Shift ${index + 1}`,
          startTime: '08:00',
          dueTime: '16:00',
        }));
        await client.query(
          `insert into public.duty_series (
             society_id, title, instructions, schedule,
             worker_membership_id, reviewer_membership_id,
             created_by, updated_by
           ) values (
             $1, 'Eight daily shifts', 'Record each shift.',
             $2::jsonb, $3, $4, $5, $5
           )`,
          [
            societyId,
            JSON.stringify({
              kind: 'shifts',
              startDate: dates.rows[0]!.start_date,
              endDate: dates.rows[0]!.end_date,
              weekdays: [1, 2, 3, 4, 5, 6, 7],
              shifts,
              holiday: 'keep',
            }),
            workerMembership,
            reviewerMembership,
            admin,
          ],
        );
        return { societyId, admin };
      });

      const first = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query<{ result: { created: number } }>(
            'select public.duties_generate($1, 1) as result',
            [fixture.societyId],
          ),
        { commit: true },
      );
      expect(first.rows[0]?.result.created).toBe(200);
      const second = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query<{ result: { created: number } }>(
            'select public.duties_generate($1, 1) as result',
            [fixture.societyId],
          ),
        { commit: true },
      );
      expect(second.rows[0]?.result.created).toBeGreaterThan(0);
      const remaining = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query<{ result: { created: number } }>(
            'select public.duties_generate($1, 10) as result',
            [fixture.societyId],
          ),
        { commit: true },
      );
      expect(remaining.rows[0]?.result.created).toBeGreaterThanOrEqual(0);
      const count = await database.asSuperuser((client) =>
        client.query<{ count: number }>(
          `select count(*)::int as count
           from public.duty_occurrences where society_id = $1`,
          [fixture.societyId],
        ),
      );
      expect(count.rows[0]?.count).toBe(232);
    } finally {
      await database.drop();
    }
  });
});
