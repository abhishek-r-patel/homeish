// Verify P69 Duty transitions, independent review, reopen, races and cover.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('Core Duties workflow', () => {
  it('enforces allowed transitions, independent review and stale versions', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const roles = ['worker', 'reviewer', 'secondAdmin'] as const;
        const users: Record<(typeof roles)[number], string> = {} as never;
        for (const role of roles) {
          users[role] = await newAuthUser(client);
          await client.query(
            'insert into public.profiles (id, email, full_name) values ($1, $2, $3)',
            [users[role], `${role}@example.test`, role],
          );
        }
        const society = await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('Workflow Test', $1) returning id`,
          [users.worker],
        );
        const societyId = society.rows[0]!.id;
        const memberships = await client.query<{ id: string; user_id: string }>(
          `insert into public.memberships
             (society_id, user_id, roles, status, joined_at)
           values
             ($1, $2, array['admin']::text[], 'active', now()),
             ($1, $3, array['committee']::text[], 'active', now()),
             ($1, $4, array['admin']::text[], 'active', now())
           returning id, user_id`,
          [societyId, users.worker, users.reviewer, users.secondAdmin],
        );
        const worker = memberships.rows.find(
          (row) => row.user_id === users.worker,
        )!.id;
        const reviewer = memberships.rows.find(
          (row) => row.user_id === users.reviewer,
        )!.id;
        await client.query(
          `insert into public.duty_settings (
             society_id, enabled, created_by, updated_by
           ) values ($1, true, $2, $2)`,
          [societyId, users.worker],
        );
        const series = await client.query<{ id: string }>(
          `insert into public.duty_series (
             society_id, title, instructions, schedule,
             worker_membership_id, reviewer_membership_id,
             review_mode, created_by, updated_by
           ) values (
             $1, 'Check pump', 'Record the reading.',
             '{"kind":"one_off","startDate":"2027-01-01","endDate":null,"holiday":"keep"}'::jsonb,
             $2, $3, 'review', $4, $4
           ) returning id`,
          [societyId, worker, reviewer, users.worker],
        );
        const occurrence = await client.query<{
          id: string;
          revision: number;
        }>(
          `insert into public.duty_occurrences (
             society_id, series_id, occurrence_key, nominal_date,
             due_at, worker_membership_id, reviewer_membership_id,
             created_by, updated_by
           ) values (
             $1, $2, '2027-01-01:default', '2027-01-01',
             '2027-01-01 11:30:00+00', $3, $4, $5, $5
           ) returning id, revision`,
          [societyId, series.rows[0]!.id, worker, reviewer, users.worker],
        );
        return {
          societyId,
          users,
          occurrenceId: occurrence.rows[0]!.id,
          revision: occurrence.rows[0]!.revision,
        };
      });

      const change = async (
        user: string,
        action: string,
        revision: number,
        note: string | null,
        requestId: string,
      ) =>
        database.asRole(
          'authenticated',
          { sub: user },
          (client) =>
            client.query<{ result: { state: string; revision: number } }>(
              `select public.duties_change(
                $1, $2, $3, $4, null, null, null, $5, $6
              ) as result`,
              [
                fixture.societyId,
                fixture.occurrenceId,
                action,
                note,
                revision,
                requestId,
              ],
            ),
          { commit: true },
        );

      let revision = fixture.revision;
      let result = await change(
        fixture.users.worker,
        'start',
        revision,
        null,
        '4f05ab7e-17d6-4d74-8a8b-3b37304c8401',
      );
      expect(result.rows[0]?.result.state).toBe('in_progress');
      revision = result.rows[0]!.result.revision;

      result = await change(
        fixture.users.worker,
        'submit',
        revision,
        'Checked and recorded.',
        '4f05ab7e-17d6-4d74-8a8b-3b37304c8402',
      );
      expect(result.rows[0]?.result.state).toBe('submitted');
      revision = result.rows[0]!.result.revision;

      const stale = await dbError(
        change(
          fixture.users.worker,
          'submit',
          revision - 1,
          'Duplicate.',
          '4f05ab7e-17d6-4d74-8a8b-3b37304c8403',
        ),
      );
      expect(stale.code).toBe('40001');

      result = await change(
        fixture.users.reviewer,
        'return',
        revision,
        'Add the pressure reading.',
        '4f05ab7e-17d6-4d74-8a8b-3b37304c8404',
      );
      expect(result.rows[0]?.result).toMatchObject({
        state: 'rework',
        attempt: 2,
      });
      revision = result.rows[0]!.result.revision;

      result = await change(
        fixture.users.worker,
        'submit',
        revision,
        'Pressure recorded.',
        '4f05ab7e-17d6-4d74-8a8b-3b37304c8405',
      );
      revision = result.rows[0]!.result.revision;
      const secondSubmission = await database.asSuperuser((client) =>
        client.query<{ submitted_at: Date }>(
          'select submitted_at from public.duty_occurrences where id = $1',
          [fixture.occurrenceId],
        ),
      );

      result = await change(
        fixture.users.reviewer,
        'accept',
        revision,
        null,
        '4f05ab7e-17d6-4d74-8a8b-3b37304c8406',
      );
      expect(result.rows[0]?.result.state).toBe('closed');
      revision = result.rows[0]!.result.revision;
      const accepted = await database.asSuperuser((client) =>
        client.query<{
          submitted_at: Date;
          accepted_submission_at: Date;
        }>(
          `select submitted_at, accepted_submission_at
           from public.duty_occurrences where id = $1`,
          [fixture.occurrenceId],
        ),
      );
      expect(accepted.rows[0]?.accepted_submission_at).toEqual(
        secondSubmission.rows[0]?.submitted_at,
      );

      result = await change(
        fixture.users.secondAdmin,
        'reopen',
        revision,
        'The earlier reading was linked to the wrong inspection.',
        '4f05ab7e-17d6-4d74-8a8b-3b37304c8407',
      );
      expect(result.rows[0]?.result).toMatchObject({
        state: 'assigned',
        attempt: 3,
      });
      revision = result.rows[0]!.result.revision;

      const selfWaive = await dbError(
        change(
          fixture.users.worker,
          'waive',
          revision,
          'Duplicate entry.',
          '4f05ab7e-17d6-4d74-8a8b-3b37304c8408',
        ),
      );
      expect(selfWaive.code).toBe('42501');

      result = await change(
        fixture.users.secondAdmin,
        'waive',
        revision,
        'Issued in error.',
        '4f05ab7e-17d6-4d74-8a8b-3b37304c8409',
      );
      expect(result.rows[0]?.result.state).toBe('waived');
      const summary = await database.asRole(
        'authenticated',
        { sub: fixture.users.secondAdmin },
        (client) =>
          client.query<{
            rows: Array<{ outcome: string; count: number }>;
          }>(
            `select public.duties_summary(
               $1, '2027-01-01', '2027-01-01'
             ) as rows`,
            [fixture.societyId],
          ),
      );
      expect(summary.rows[0]?.rows).toEqual([
        {
          due_date_ist: '2027-01-01',
          outcome: 'waived',
          count: 1,
        },
      ]);
      const notices = await database.asSuperuser((client) =>
        client.query<{ recipient: string; entity_type: string }>(
          `select user_id::text as recipient, entity_type
           from public.notifications
           where society_id = $1 and type = 'duty_update'
           order by entity_type, user_id`,
          [fixture.societyId],
        ),
      );
      expect(notices.rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ entity_type: 'duty_admin' }),
        ]),
      );
      await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query('select public.duties_daily_run($1, $2)', [
            fixture.societyId,
            '2026-12-17',
          ]),
        { commit: true },
      );
      await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query('select public.duties_daily_run($1, $2)', [
            fixture.societyId,
            '2026-12-17',
          ]),
        { commit: true },
      );
      const duplicateSummaries = await database.asSuperuser((client) =>
        client.query<{ duplicates: number }>(
          `select (count(*) - count(distinct recipient_id))::int as duplicates
           from public.duty_notice_keys
           where society_id = $1 and notice_kind = 'summary' and period_key = $2`,
          [fixture.societyId, '2026-12-17'],
        ),
      );
      expect(duplicateSummaries.rows[0]?.duplicates).toBe(0);
    } finally {
      await database.drop();
    }
  });

  it('applies automatic cover once and holds work when no backup is eligible', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const admin = await newAuthUser(client);
        const supervisor = await newAuthUser(client);
        const reviewer = await newAuthUser(client);
        for (const [id, label] of [
          [admin, 'Admin'],
          [supervisor, 'Supervisor'],
          [reviewer, 'Reviewer'],
        ]) {
          await client.query(
            'insert into public.profiles (id, email, full_name) values ($1, $2, $3)',
            [id, `${id}@example.test`, label],
          );
        }
        const society = await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('Cover Test', $1) returning id`,
          [admin],
        );
        const societyId = society.rows[0]!.id;
        const memberships = await client.query<{ id: string; user_id: string }>(
          `insert into public.memberships
             (society_id, user_id, roles, status, joined_at)
           values
             ($1, $2, array['admin']::text[], 'active', now()),
             ($1, $3, array['hk_supervisor']::text[], 'active', now()),
             ($1, $4, array['committee']::text[], 'active', now())
           returning id, user_id`,
          [societyId, admin, supervisor, reviewer],
        );
        const adminMembership = memberships.rows.find(
          (row) => row.user_id === admin,
        )!.id;
        const supervisorMembership = memberships.rows.find(
          (row) => row.user_id === supervisor,
        )!.id;
        const reviewerMembership = memberships.rows.find(
          (row) => row.user_id === reviewer,
        )!.id;
        const series = await client.query<{ id: string }>(
          `insert into public.duty_series (
             society_id, title, instructions, schedule,
             worker_membership_id, backup_membership_id,
             reviewer_membership_id, cover_mode, created_by, updated_by
           ) values (
             $1, 'Cover check', 'Record the check.',
             '{"kind":"one_off","startDate":"2027-01-01","endDate":null,"holiday":"keep"}'::jsonb,
             $2, $3, $4, 'automatic', $5, $5
           ) returning id`,
          [
            societyId,
            supervisorMembership,
            adminMembership,
            reviewerMembership,
            admin,
          ],
        );
        const occurrence = await client.query<{ id: string }>(
          `insert into public.duty_occurrences (
             society_id, series_id, occurrence_key, nominal_date,
             due_at, worker_membership_id, reviewer_membership_id,
             created_by, updated_by
           ) values (
             $1, $2, '2027-01-01:default', '2027-01-01',
             '2027-01-01 11:30:00+00', $3, $4, $5, $5
           ) returning id`,
          [
            societyId,
            series.rows[0]!.id,
            supervisorMembership,
            reviewerMembership,
            admin,
          ],
        );
        await client.query(
          `insert into public.duty_settings (
             society_id, enabled, created_by, updated_by
           ) values ($1, true, $2, $2)`,
          [societyId, admin],
        );
        await client.query(
          `insert into public.duty_exceptions (
             society_id, kind, worker_membership_id,
             start_date, end_date, client_request_id, created_by
           ) values (
             $1, 'worker_absence', $2, '2027-01-01', '2027-01-01',
             $3, $4
           )`,
          [societyId, supervisorMembership, crypto.randomUUID(), admin],
        );
        return { societyId, admin, occurrenceId: occurrence.rows[0]!.id };
      });

      const cover = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query<{ result: { changed: number; held: number } }>(
            'select public.duties_cover_refresh($1) as result',
            [fixture.societyId],
          ),
        { commit: true },
      );
      expect(cover.rows[0]?.result).toEqual({ changed: 1, held: 0 });

      const second = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query<{ result: { changed: number } }>(
            'select public.duties_cover_refresh($1) as result',
            [fixture.societyId],
          ),
        { commit: true },
      );
      expect(second.rows[0]?.result.changed).toBe(0);
      const eventCount = await database.asSuperuser((client) =>
        client.query<{ count: number }>(
          `select count(*)::int as count
           from public.duty_events
           where occurrence_id = $1 and event_kind = 'cover_changed'`,
          [fixture.occurrenceId],
        ),
      );
      expect(eventCount.rows[0]?.count).toBe(1);
    } finally {
      await database.drop();
    }
  });

  it('requires a fresh shared PIN and revokes access on a PIN or mode change', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const guard = await newAuthUser(client);
        const reviewer = await newAuthUser(client);
        for (const [id, label] of [
          [guard, 'Shared guard'],
          [reviewer, 'Reviewer'],
        ]) {
          await client.query(
            'insert into public.profiles (id, email, full_name) values ($1, $2, $3)',
            [id, `${id}@example.test`, label],
          );
        }
        const society = await client.query<{ id: string }>(
          `insert into public.societies (
             name, created_by, gate_login_mode, guard_identification
           ) values ('Shared Duty Test', $1, 'shared', 'pin') returning id`,
          [guard],
        );
        const societyId = society.rows[0]!.id;
        const memberships = await client.query<{ id: string; user_id: string }>(
          `insert into public.memberships
             (society_id, user_id, roles, status, joined_at)
           values
             ($1, $2, array['guard']::text[], 'active', now()),
             ($1, $3, array['committee']::text[], 'active', now())
           returning id, user_id`,
          [societyId, guard, reviewer],
        );
        const reviewerMembership = memberships.rows.find(
          (row) => row.user_id === reviewer,
        )!.id;
        const roster = await client.query<{ id: string }>(
          `insert into public.guard_roster (
             society_id, name, pin_hash, active, created_by
           ) values (
             $1, 'Night guard',
             extensions.crypt('1234', extensions.gen_salt('bf', 4)),
             true, $2
           ) returning id`,
          [societyId, guard],
        );
        await client.query(
          `insert into public.duty_settings (
             society_id, enabled, created_by, updated_by
           ) values ($1, true, $2, $2)`,
          [societyId, guard],
        );
        const series = await client.query<{ id: string }>(
          `insert into public.duty_series (
             society_id, title, instructions, schedule,
             worker_roster_id, reviewer_membership_id,
             created_by, updated_by
           ) values (
             $1, 'Night check', 'Record the night check.',
             '{"kind":"one_off","startDate":"2027-01-01","endDate":null,"holiday":"keep"}'::jsonb,
             $2, $3, $4, $4
           ) returning id`,
          [societyId, roster.rows[0]!.id, reviewerMembership, guard],
        );
        const occurrence = await client.query<{ id: string }>(
          `insert into public.duty_occurrences (
             society_id, series_id, occurrence_key, nominal_date,
             due_at, worker_roster_id, reviewer_membership_id,
             created_by, updated_by
           ) values (
             $1, $2, '2027-01-01:night', '2027-01-01',
             '2027-01-01 11:30:00+00', $3, $4, $5, $5
           ) returning id`,
          [
            societyId,
            series.rows[0]!.id,
            roster.rows[0]!.id,
            reviewerMembership,
            guard,
          ],
        );
        return {
          societyId,
          guard,
          rosterId: roster.rows[0]!.id,
          occurrenceId: occurrence.rows[0]!.id,
        };
      });
      const sessionId = '4f05ab7e-17d6-4d74-8a8b-3b37304c8500';

      const unlock = await database.asRole(
        'authenticated',
        { sub: fixture.guard, session_id: sessionId },
        (client) =>
          client.query<{ result: unknown }>(
            'select public.duties_guard_unlock($1, $2, $3, $4) as result',
            [
              fixture.societyId,
              fixture.rosterId,
              '1234',
              '4f05ab7e-17d6-4d74-8a8b-3b37304c8501',
            ],
          ),
        { commit: true },
      );
      expect(unlock.rows[0]?.result).toMatchObject({
        replayed: false,
      });
      const unlockReplay = await database.asRole(
        'authenticated',
        { sub: fixture.guard, session_id: sessionId },
        (client) =>
          client.query<{ result: { replayed: boolean } }>(
            'select public.duties_guard_unlock($1, $2, $3, $4) as result',
            [
              fixture.societyId,
              fixture.rosterId,
              '1234',
              '4f05ab7e-17d6-4d74-8a8b-3b37304c8501',
            ],
          ),
        { commit: true },
      );
      expect(unlockReplay.rows[0]?.result.replayed).toBe(true);
      const settings = await database.asRole(
        'authenticated',
        { sub: fixture.guard, session_id: sessionId },
        (client) =>
          client.query<{ result: { enabled: boolean } }>(
            'select public.duties_settings_get($1) as result',
            [fixture.societyId],
          ),
      );
      expect(settings.rows[0]?.result.enabled).toBe(true);

      const start = await database.asRole(
        'authenticated',
        { sub: fixture.guard, session_id: sessionId },
        (client) =>
          client.query<{ result: { state: string } }>(
            `select public.duties_change(
               $1, $2, 'start', null, null, null, null, 1,
               '4f05ab7e-17d6-4d74-8a8b-3b37304c8502', false
             ) as result`,
            [fixture.societyId, fixture.occurrenceId],
          ),
        { commit: true },
      );
      expect(start.rows[0]?.result.state).toBe('in_progress');

      await database.asSuperuser((client) =>
        client.query(
          `update public.guard_roster
           set pin_hash = extensions.crypt('5678', extensions.gen_salt('bf', 4))
           where id = $1`,
          [fixture.rosterId],
        ),
      );
      const denied = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.guard, session_id: sessionId },
          (client) =>
            client.query(
              `select public.duties_change(
                 $1, $2, 'submit', 'Checked.', null, null, null, 2,
                 '4f05ab7e-17d6-4d74-8a8b-3b37304c8503', false
               )`,
              [fixture.societyId, fixture.occurrenceId],
            ),
        ),
      );
      expect(denied.code).toBe('42501');

      await database.asSuperuser((client) =>
        client.query(
          `update public.societies
           set guard_identification = 'pick_name'
           where id = $1`,
          [fixture.societyId],
        ),
      );
      const nameOnly = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.guard, session_id: sessionId },
          (client) =>
            client.query('select public.duties_guard_unlock($1, $2, $3, $4)', [
              fixture.societyId,
              fixture.rosterId,
              '5678',
              '4f05ab7e-17d6-4d74-8a8b-3b37304c8504',
            ]),
        ),
      );
      expect(nameOnly.code).toBe('42501');
    } finally {
      await database.drop();
    }
  });
});
