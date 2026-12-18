// Verify P71B inspection identity, rechecks, Duty gating, notices and roles.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

type Fixture = {
  database: TestDatabase;
  societyId: string;
  adminId: string;
  supervisorId: string;
  reviewerId: string;
  adminMembership: string;
  reviewerMembership: string;
  pointId: string;
};

async function createFixture(): Promise<Fixture> {
  const database = await createTestDatabase();
  const values = await database.asSuperuser(async (client) => {
    const adminId = await newAuthUser(client, 'inspection-admin@example.test');
    const supervisorId = await newAuthUser(
      client,
      'inspection-supervisor@example.test',
    );
    const reviewerId = await newAuthUser(
      client,
      'inspection-reviewer@example.test',
    );
    for (const [id, label] of [
      [adminId, 'Inspection Admin'],
      [supervisorId, 'Inspection Supervisor'],
      [reviewerId, 'Inspection Reviewer'],
    ] as const) {
      await client.query(
        `insert into public.profiles (id, email, full_name)
         values ($1, $2, $3)`,
        [id, `${id}@example.test`, label],
      );
    }
    const societyId = (
      await client.query<{ id: string }>(
        `insert into public.societies (name, created_by)
         values ('Inspection Society', $1) returning id`,
        [adminId],
      )
    ).rows[0]!.id;
    const memberships = await client.query<{
      id: string;
      user_id: string;
    }>(
      `insert into public.memberships (society_id, user_id, roles, status)
       values
         ($1, $2, array['admin']::text[], 'active'),
         ($1, $3, array['hk_supervisor']::text[], 'active'),
         ($1, $4, array['committee']::text[], 'active')
       returning id, user_id`,
      [societyId, adminId, supervisorId, reviewerId],
    );
    await client.query(
      `insert into public.module_configs (society_id, module_key, enabled)
       values ($1, 'service_request', true)`,
      [societyId],
    );
    await client.query(
      `insert into public.duty_settings (
         society_id, enabled, created_by, updated_by
       ) values ($1, true, $2, $2)`,
      [societyId, adminId],
    );
    const areaId = (
      await client.query<{ id: string }>(
        `insert into public.core_work_areas (
           society_id, label, created_by
         ) values ($1, 'Lobby', $2) returning id`,
        [societyId, adminId],
      )
    ).rows[0]!.id;
    const point = await client.query<{ id: string }>(
      `insert into public.service_request_inspection_points (
         society_id, name, location_note, sort_order, active,
         area_id, expected_time, self_recheck_allowed, created_by, updated_by
       ) values (
         $1, 'Lobby lights', 'By the lift', 10, true, $2, '00:01',
         false, $3, $3
       ) returning id`,
      [societyId, areaId, adminId],
    );
    return {
      societyId,
      adminId,
      supervisorId,
      reviewerId,
      adminMembership: memberships.rows.find((row) => row.user_id === adminId)!
        .id,
      reviewerMembership: memberships.rows.find(
        (row) => row.user_id === reviewerId,
      )!.id,
      pointId: point.rows[0]!.id,
    };
  });
  return { database, ...values };
}

async function call<T>(
  fixture: Fixture,
  userId: string,
  sql: string,
  params: unknown[],
) {
  return fixture.database.asRole(
    'authenticated',
    { sub: userId },
    async (client) =>
      (await client.query<{ result: T }>(sql, params)).rows[0]!.result,
    { commit: true },
  );
}

describe.skipIf(!hasDatabase)('database inspection rechecks', () => {
  it('groups same-day observations by one unresolved issue and flags missed times', async () => {
    const fixture = await createFixture();
    try {
      const rootId = (
        await fixture.database.asSuperuser((client) =>
          client.query<{ id: string }>(
            `insert into public.service_request_round_checks (
               society_id, point_id, check_date, result, note,
               checked_by, client_request_id
             ) values (
               $1, $2, (now() at time zone 'Asia/Kolkata')::date - 1,
               'issue', 'Water stain', $3, gen_random_uuid()
             ) returning id`,
            [fixture.societyId, fixture.pointId, fixture.adminId],
          ),
        )
      ).rows[0]!.id;
      const rootIssue = await fixture.database.asSuperuser((client) =>
        client.query<{ id: string }>(
          `select id from public.service_request_round_issues
           where society_id = $1 and root_check_id = $2`,
          [fixture.societyId, rootId],
        ),
      );
      const repeated = await call<{ issue_id: string }>(
        fixture,
        fixture.adminId,
        `select public.request_round_check_record_p71(
           $1, $2, 'issue', 'Stain remains', 'none', null, null, null,
           $3, $4, 'same', $5
         ) as result`,
        [
          fixture.societyId,
          fixture.pointId,
          crypto.randomUUID(),
          crypto.randomUUID(),
          rootIssue.rows[0]!.id,
        ],
      );
      expect(repeated.issue_id).toBe(rootIssue.rows[0]!.id);
      const rows = await fixture.database.asSuperuser((client) =>
        client.query<{ issues: number; checks: number }>(
          `select
             (select count(*)::int from public.service_request_round_issues
              where society_id = $1) as issues,
             (select count(*)::int from public.service_request_round_checks
              where society_id = $1) as checks`,
          [fixture.societyId],
        ),
      );
      expect(rows.rows[0]).toEqual({ issues: 1, checks: 2 });

      const missedPoint = await call<{ points: Array<{ missed: boolean }> }>(
        fixture,
        fixture.adminId,
        'select public.request_rounds_today($1) as result',
        [fixture.societyId],
      );
      expect(missedPoint.points[0]?.missed).toBe(false);
      const secondPoint = await call<{ id: string }>(
        fixture,
        fixture.adminId,
        `select public.request_inspection_point_save_p71(
           $1, null, 'Pump room', null, 20, true, null, '00:01'::time,
           false, null, $2
         ) as result`,
        [fixture.societyId, crypto.randomUUID()],
      );
      const missed = await call<{
        points: Array<{ id: string; missed: boolean }>;
      }>(
        fixture,
        fixture.adminId,
        'select public.request_rounds_today($1) as result',
        [fixture.societyId],
      );
      expect(
        missed.points.find((point) => point.id === secondPoint.id)?.missed,
      ).toBe(true);
    } finally {
      await fixture.database.drop();
    }
  });

  it('allows repeatable standalone rechecks but preserves permissions', async () => {
    const fixture = await createFixture();
    try {
      const first = await call<{ issue_id: string }>(
        fixture,
        fixture.adminId,
        `select public.request_round_check_record_p71(
           $1, $2, 'issue', 'Bulb failed', 'none', null, null, null,
           $3, $4, 'new', null
         ) as result`,
        [
          fixture.societyId,
          fixture.pointId,
          crypto.randomUUID(),
          crypto.randomUUID(),
        ],
      );
      const denied = await dbError(
        call(
          fixture,
          fixture.reviewerId,
          'select public.request_rounds_unresolved($1) as result',
          [fixture.societyId],
        ),
      );
      expect(denied.code).toBe('42501');

      const fail = await call<{ id: string; sequence: number; result: string }>(
        fixture,
        fixture.supervisorId,
        `select public.request_round_recheck_record(
           $1, $2, null, 'fail', 'Vendor electrician',
           'The light still flickers', true, $3, $4
         ) as result`,
        [
          fixture.societyId,
          first.issue_id,
          crypto.randomUUID(),
          crypto.randomUUID(),
        ],
      );
      expect(fail).toMatchObject({ sequence: 1, result: 'fail' });
      const pass = await call<{ sequence: number; result: string }>(
        fixture,
        fixture.supervisorId,
        `select public.request_round_recheck_record(
           $1, $2, null, 'pass', 'Vendor electrician',
           'The replacement light stayed on', true, $3, $4
         ) as result`,
        [
          fixture.societyId,
          first.issue_id,
          crypto.randomUUID(),
          crypto.randomUUID(),
        ],
      );
      expect(pass).toEqual(
        expect.objectContaining({ sequence: 2, result: 'pass' }),
      );
      const history = await call<
        Array<{ status: string; rechecks: unknown[] }>
      >(
        fixture,
        fixture.supervisorId,
        'select public.request_rounds_unresolved($1) as result',
        [fixture.societyId],
      );
      expect(history[0]).toMatchObject({ status: 'resolved' });
      expect(history[0]?.rechecks).toHaveLength(2);
    } finally {
      await fixture.database.drop();
    }
  });

  it('waits for a passed recheck before closing a linked simple Duty', async () => {
    const fixture = await createFixture();
    try {
      const inspection = await call<{ issue_id: string }>(
        fixture,
        fixture.adminId,
        `select public.request_round_check_record_p71(
           $1, $2, 'issue', 'Pump leak', 'none', null, null, null,
           $3, $4, 'new', null
         ) as result`,
        [
          fixture.societyId,
          fixture.pointId,
          crypto.randomUUID(),
          crypto.randomUUID(),
        ],
      );
      await call(
        fixture,
        fixture.adminId,
        `select public.duties_source_rule_save(
           $1, 'inspection', true, true, 1, 0, 1, 'membership', $2,
           null, null, $3, 'manual', 'none', 'simple', 0, $4
         ) as result`,
        [
          fixture.societyId,
          fixture.adminMembership,
          fixture.reviewerMembership,
          crypto.randomUUID(),
        ],
      );
      await call(
        fixture,
        fixture.adminId,
        `select public.duties_source_reconcile(
           $1, 'inspection', 20
         ) as result`,
        [fixture.societyId],
      );
      const occurrence = await fixture.database.asSuperuser((client) =>
        client.query<{ id: string; revision: number }>(
          `select occurrence.id, occurrence.revision
           from public.duty_occurrences as occurrence
           join public.duty_series as series
             on series.id = occurrence.series_id
            and series.society_id = occurrence.society_id
           where occurrence.society_id = $1
             and series.source_reference = $2`,
          [fixture.societyId, inspection.issue_id],
        ),
      );
      const occurrenceId = occurrence.rows[0]!.id;
      const submitted = await call<{ state: string; revision: number }>(
        fixture,
        fixture.adminId,
        `select public.duties_change(
           $1, $2, 'submit', 'Repair completed', null, null, null,
           $3, $4, false
         ) as result`,
        [
          fixture.societyId,
          occurrenceId,
          occurrence.rows[0]!.revision,
          crypto.randomUUID(),
        ],
      );
      expect(submitted.state).toBe('submitted');
      const pending = await call<
        Array<{ status: string; occurrence_id: string }>
      >(
        fixture,
        fixture.adminId,
        'select public.duties_inspection_rechecks($1) as result',
        [fixture.societyId],
      );
      expect(pending[0]?.status).toBe('pending');

      const beforePass = await fixture.database.asSuperuser((client) =>
        client.query<{ id: string }>(
          `select id from public.service_request_rechecks
           where society_id = $1 and duty_occurrence_id = $2`,
          [fixture.societyId, occurrenceId],
        ),
      );
      await call(
        fixture,
        fixture.supervisorId,
        `select public.request_round_recheck_record(
           $1, $2, $3, 'fail', null, 'Leak continues', true, $4, $5
         ) as result`,
        [
          fixture.societyId,
          inspection.issue_id,
          beforePass.rows[0]!.id,
          crypto.randomUUID(),
          crypto.randomUUID(),
        ],
      );
      const rework = await fixture.database.asSuperuser((client) =>
        client.query<{ state: string; attempt: number; revision: number }>(
          `select state, attempt, revision
           from public.duty_occurrences
           where society_id = $1 and id = $2`,
          [fixture.societyId, occurrenceId],
        ),
      );
      expect(rework.rows[0]).toMatchObject({ state: 'rework', attempt: 2 });

      await call(
        fixture,
        fixture.adminId,
        `select public.duties_change(
           $1, $2, 'submit', 'New seal fitted', null, null, null,
           $3, $4, false
         ) as result`,
        [
          fixture.societyId,
          occurrenceId,
          rework.rows[0]!.revision,
          crypto.randomUUID(),
        ],
      );
      const pendingAgain = await fixture.database.asSuperuser((client) =>
        client.query<{ id: string }>(
          `select id from public.service_request_rechecks
           where society_id = $1 and duty_occurrence_id = $2
             and duty_attempt = 2 and result = 'pending'`,
          [fixture.societyId, occurrenceId],
        ),
      );
      await call(
        fixture,
        fixture.supervisorId,
        `select public.request_round_recheck_record(
           $1, $2, $3, 'pass', null, 'Dry after testing', true, $4, $5
         ) as result`,
        [
          fixture.societyId,
          inspection.issue_id,
          pendingAgain.rows[0]!.id,
          crypto.randomUUID(),
          crypto.randomUUID(),
        ],
      );
      const closed = await fixture.database.asSuperuser((client) =>
        client.query<{ state: string; attempt: number; accepted: Date | null }>(
          `select state, attempt, accepted_submission_at as accepted
           from public.duty_occurrences
           where society_id = $1 and id = $2`,
          [fixture.societyId, occurrenceId],
        ),
      );
      expect(closed.rows[0]?.state).toBe('closed');
      expect(closed.rows[0]?.attempt).toBe(2);
      expect(closed.rows[0]?.accepted).not.toBeNull();
    } finally {
      await fixture.database.drop();
    }
  });

  it('keeps inspection inbox notices while push defaults off', async () => {
    const fixture = await createFixture();
    try {
      const topics = await call<
        Array<{ topic: string; push_enabled: boolean }>
      >(
        fixture,
        fixture.supervisorId,
        'select public.notifications_staff_topics($1) as result',
        [fixture.societyId],
      );
      expect(topics).toContainEqual({
        topic: 'inspection_recheck',
        push_enabled: false,
      });
      const firstCatchup = await fixture.database.asRole(
        'service_role',
        null,
        async (client) =>
          (
            await client.query<{ result: { notices: number } }>(
              `select public.service_request_inspection_daily(
                 $1, (now() at time zone 'Asia/Kolkata')::date
               ) as result`,
              [fixture.societyId],
            )
          ).rows[0]!.result,
        { commit: true },
      );
      expect(firstCatchup.notices).toBe(2);
      const repeatedCatchup = await fixture.database.asRole(
        'service_role',
        null,
        async (client) =>
          (
            await client.query<{ result: { notices: number } }>(
              `select public.service_request_inspection_daily(
                 $1, (now() at time zone 'Asia/Kolkata')::date
               ) as result`,
              [fixture.societyId],
            )
          ).rows[0]!.result,
        { commit: true },
      );
      expect(repeatedCatchup.notices).toBe(0);
      await call(
        fixture,
        fixture.adminId,
        `select public.request_round_check_record_p71(
           $1, $2, 'issue', 'Loose fitting', 'none', null, null, null,
           $3, $4, 'new', null
         ) as result`,
        [
          fixture.societyId,
          fixture.pointId,
          crypto.randomUUID(),
          crypto.randomUUID(),
        ],
      );
      const notices = await fixture.database.asSuperuser((client) =>
        client.query<{ type: string }>(
          `select type from public.notifications
           where society_id = $1
             and user_id in ($2, $3)`,
          [fixture.societyId, fixture.adminId, fixture.supervisorId],
        ),
      );
      expect(notices.rows.map((row) => row.type)).toContain('inspection_issue');
      await fixture.database.asRole(
        'authenticated',
        { sub: fixture.supervisorId },
        (client) =>
          client.query(
            `select public.notifications_set_staff_push(
               $1, 'inspection_recheck', true, $2
             )`,
            [fixture.societyId, crypto.randomUUID()],
          ),
        { commit: true },
      );
      const changed = await call<
        Array<{ topic: string; push_enabled: boolean }>
      >(
        fixture,
        fixture.supervisorId,
        'select public.notifications_staff_topics($1) as result',
        [fixture.societyId],
      );
      expect(
        changed.find((topic) => topic.topic === 'inspection_recheck')
          ?.push_enabled,
      ).toBe(true);
    } finally {
      await fixture.database.drop();
    }
  });
});
