// Verify P71A household history, workforce planning, statements and Staff alerts.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

type User = 'admin' | 'residentA' | 'residentB' | 'guard' | 'supervisor';

async function createFixture() {
  const database = await createTestDatabase();
  const fixture = await database.asSuperuser(async (client) => {
    const users = {} as Record<User, string>;
    for (const name of [
      'admin',
      'residentA',
      'residentB',
      'guard',
      'supervisor',
    ] as const) {
      users[name] = await newAuthUser(client, `p71-${name}@example.test`);
      await client.query(
        `insert into public.profiles (id, email, full_name)
         values ($1, $2, $3)`,
        [users[name], `p71-${name}@example.test`, `P71 ${name}`],
      );
    }
    const societyId = (
      await client.query<{ id: string }>(
        `insert into public.societies (name, created_by, timezone, gate_login_mode)
         values ('P71A Society', $1, 'Asia/Kolkata', 'individual')
         returning id`,
        [users.admin],
      )
    ).rows[0]!.id;
    await client.query(
      `insert into public.module_configs (society_id, module_key, enabled, settings)
       values ($1, 'core', true, '{}'::jsonb),
              ($1, 'staff', true, '{}'::jsonb),
              ($1, 'vendor', true, '{}'::jsonb)`,
      [societyId],
    );
    const memberships = (
      await client.query<{ id: string; user_id: string }>(
        `insert into public.memberships (society_id, user_id, roles, status)
         values ($1, $2, array['admin']::text[], 'active'),
                ($1, $3, array['resident']::text[], 'active'),
                ($1, $4, array['resident']::text[], 'active'),
                ($1, $5, array['guard']::text[], 'active'),
                ($1, $6, array['hk_supervisor']::text[], 'active')
         returning id, user_id`,
        [
          societyId,
          users.admin,
          users.residentA,
          users.residentB,
          users.guard,
          users.supervisor,
        ],
      )
    ).rows;
    const membership = (user: User) =>
      memberships.find((row) => row.user_id === users[user])!.id;
    const units = (
      await client.query<{ id: string; number: string }>(
        `insert into public.units (society_id, number, created_by)
         values ($1, 'A-101', $2), ($1, 'B-202', $2)
         returning id, number`,
        [societyId, users.admin],
      )
    ).rows;
    await client.query(
      `insert into public.unit_occupants (
         society_id, unit_id, membership_id, relationship, is_primary,
         is_approver, status, created_by
       )
       values ($1, $2, $3, 'owner', true, true, 'active', $5),
              ($1, $4, $6, 'owner', true, true, 'active', $5)`,
      [
        societyId,
        units[0]!.id,
        membership('residentA'),
        units[1]!.id,
        users.admin,
        membership('residentB'),
      ],
    );
    const guardId = (
      await client.query<{ id: string }>(
        `insert into public.guard_roster (
           society_id, name, membership_id, created_by
         ) values ($1, 'P71 Guard', $2, $3) returning id`,
        [societyId, membership('guard'), users.admin],
      )
    ).rows[0]!.id;
    const teamId = (
      await client.query<{ id: string }>(
        `select id from public.staff_teams
         where society_id = $1 and name = 'General'`,
        [societyId],
      )
    ).rows[0]!.id;
    const domesticId = (
      await client.query<{ id: string; staff_code: string }>(
        `insert into public.staff_members (
           society_id, staff_type, full_name, phone, photo_path, job_role,
           police_verified, status, created_by
         ) values (
           $1::uuid, 'domestic', 'Synthetic Helper', '+15550000100',
           $3,
           'Helper', true, 'active', $2
         ) returning id, staff_code`,
        [
          societyId,
          users.admin,
          `${societyId}/staff/${users.admin}/${crypto.randomUUID()}.jpg`,
        ],
      )
    ).rows[0]!;
    const domesticLinkId = (
      await client.query<{ id: string }>(
        `insert into public.staff_unit_links (
           society_id, staff_id, unit_id, status, created_by, decided_by, decided_at
         ) values ($1, $2, $3, 'active', $4, $4, now())
         returning id`,
        [societyId, domesticId.id, units[0]!.id, users.admin],
      )
    ).rows[0]!.id;
    const societyStaff = [];
    for (let index = 0; index < 2; index += 1) {
      societyStaff.push(
        (
          await client.query<{ id: string }>(
            `insert into public.staff_members (
               society_id, staff_type, full_name, phone, photo_path, job_role,
               police_verified, status, employment_status, created_by
             ) values (
               $1::uuid, 'society', $2, $3, $5,
               'Guard', true, 'active', 'active', $4
             ) returning id`,
            [
              societyId,
              `Society Worker ${index + 1}`,
              `+1555000020${index}`,
              users.admin,
              `${societyId}/staff/${users.admin}/${crypto.randomUUID()}.jpg`,
            ],
          )
        ).rows[0]!.id,
      );
    }
    return {
      domesticId: domesticId.id,
      domesticCode: domesticId.staff_code,
      domesticLinkId,
      guardId,
      societyId,
      societyStaff,
      teamId,
      unitA: units[0]!.id,
      unitB: units[1]!.id,
      users,
      membershipId: membership('supervisor'),
    };
  });
  return { database, fixture };
}

describe.skipIf(!hasDatabase)('database staff cover P71A', () => {
  it('keeps household periods, gate audiences and service days private', async () => {
    const { database, fixture } = await createFixture();
    try {
      const asUser = <T>(
        user: User,
        run: (
          client: Parameters<Parameters<typeof database.asRole<T>>[2]>[0],
        ) => Promise<T>,
      ) =>
        database.asRole('authenticated', { sub: fixture.users[user] }, run, {
          commit: true,
        });
      const residentPeriods = await asUser('residentA', async (client) =>
        client.query<{ result: unknown }>(
          `select public.staff_period_list($1) as result`,
          [fixture.societyId],
        ),
      );
      expect(residentPeriods.rows[0]!.result as unknown[]).toHaveLength(1);
      const hidden = await asUser('residentB', async (client) =>
        client.query<{ result: unknown[] }>(
          `select public.staff_period_list($1) as result`,
          [fixture.societyId],
        ),
      );
      expect(hidden.rows[0]!.result).toEqual([]);

      const gateRows = await asUser('guard', async (client) =>
        client.query<{ result: unknown[] }>(
          `select public.staff_gate_list_cover($1, $2) as result`,
          [fixture.societyId, fixture.unitA],
        ),
      );
      expect(gateRows.rows[0]!.result[0]).toMatchObject({
        entry_allowed: true,
        clearance_required: false,
      });
      const attendanceId = await asUser(
        'guard',
        async (client) =>
          (
            await client.query<{ id: string }>(
              `select public.staff_check_in_cover($1, $2, $3, $4, $5) as id`,
              [
                fixture.societyId,
                fixture.unitA,
                fixture.domesticCode,
                fixture.guardId,
                'p71-check-in',
              ],
            )
          ).rows[0]!.id,
      );
      await expect(
        asUser('guard', (client) =>
          client.query(
            `select public.staff_check_in_cover($1, $2, $3, $4, $5)`,
            [
              fixture.societyId,
              fixture.unitA,
              fixture.domesticCode,
              fixture.guardId,
              'p71-check-in-duplicate',
            ],
          ),
        ),
      ).rejects.toMatchObject({ code: '23505' });
      await asUser('guard', (client) =>
        client.query(`select public.staff_check_out($1, $2, $3, $4)`, [
          fixture.societyId,
          attendanceId,
          fixture.guardId,
          'p71-check-out',
        ]),
      );
      const period = (
        await database.asSuperuser((client) =>
          client.query<{ id: string; today: string }>(
            `select period.id, private.staff_local_date(period.society_id)::text as today
             from public.staff_unit_periods as period
             where period.society_id = $1`,
            [fixture.societyId],
          ),
        )
      ).rows[0]!;
      const preview = await asUser(
        'residentA',
        async (client) =>
          (
            await client.query<{
              result: { version: string; days: { date: string }[] };
            }>(
              `select public.staff_gate_days_preview(
               $1, $2, date_trunc('month', current_date)::date
             ) as result`,
              [fixture.societyId, period.id],
            )
          ).rows[0]!.result,
      );
      expect(preview.days).toContainEqual(
        expect.objectContaining({ date: period.today }),
      );
      const saved = await asUser('residentA', async (client) =>
        client.query<{ saved: number }>(
          `select public.staff_gate_days_mark(
             $1, $2, date_trunc('month', $3::date)::date,
             ARRAY[$3::date], $4, $5
           ) as saved`,
          [
            fixture.societyId,
            period.id,
            period.today,
            preview.version,
            'p71-mark-days',
          ],
        ),
      );
      expect(saved.rows[0]!.saved).toBe(1);
      expect(
        (
          await dbError(
            asUser('residentB', (client) =>
              client.query(
                `select public.staff_visit_month(
                   $1, $2, date_trunc('month', current_date)::date
                 )`,
                [fixture.societyId, period.id],
              ),
            ),
          )
        ).code,
      ).toBe('42501');
    } finally {
      await database.drop();
    }
  });

  it('materialises five-week shifts, rejects overlaps and enforces delegation', async () => {
    const { database, fixture } = await createFixture();
    try {
      const dates = await database.asSuperuser((client) =>
        client.query<{ cutoff: string; week: string }>(
          `select private.staff_schedule_cutoff($1)::text as cutoff,
                  date_trunc('week', private.staff_schedule_cutoff($1))::date::text as week`,
          [fixture.societyId],
        ),
      );
      await database.asRole(
        'authenticated',
        { sub: fixture.users.admin },
        (client) =>
          client.query(
            `select public.staff_pattern_save(
               $1, null, $2, $3, null, null, 'usual',
               ARRAY[1,2,3,4,5]::smallint[], '08:00', '16:00',
               7, false, $4, null, 'p71-pattern'
             )`,
            [
              fixture.societyId,
              fixture.societyStaff[0],
              fixture.teamId,
              dates.rows[0]!.cutoff,
            ],
          ),
        { commit: true },
      );
      const preview = await database.asRole(
        'authenticated',
        { sub: fixture.users.admin },
        (client) =>
          client.query<{ result: { shifts: unknown[] } }>(
            `select public.staff_week_preview($1, $2) as result`,
            [fixture.societyId, dates.rows[0]!.week],
          ),
      );
      expect(preview.rows[0]!.result.shifts.length).toBeGreaterThan(0);
      expect(
        (
          await dbError(
            database.asRole(
              'authenticated',
              { sub: fixture.users.admin },
              (client) =>
                client.query(
                  `select public.staff_pattern_save(
                     $1, null, $2, $3, null, null, 'usual',
                     ARRAY[1,2,3,4,5]::smallint[], '08:00', '16:00',
                     7, false, $4, null, 'p71-overlap'
                   )`,
                  [
                    fixture.societyId,
                    fixture.societyStaff[0],
                    fixture.teamId,
                    dates.rows[0]!.cutoff,
                  ],
                ),
              { commit: true },
            ),
          )
        ).code,
      ).toBe('23P01');
      await database.asRole(
        'authenticated',
        { sub: fixture.users.admin },
        async (client) => {
          await client.query(
            `select public.staff_cover_settings_save(
               $1, true, 'Team Lead', 'team', false, 'p71-settings'
             )`,
            [fixture.societyId],
          );
          await client.query(
            `select public.staff_delegation_save(
               $1, $2, 'selected', 'Team Lead', ARRAY[$3]::uuid[], true, 'p71-delegation'
             )`,
            [fixture.societyId, fixture.membershipId, fixture.teamId],
          );
        },
        { commit: true },
      );
      const scoped = await database.asRole(
        'authenticated',
        { sub: fixture.users.supervisor },
        (client) =>
          client.query<{ result: { can_plan: boolean; teams: unknown[] } }>(
            `select public.staff_cover_workspace($1) as result`,
            [fixture.societyId],
          ),
      );
      expect(scoped.rows[0]!.result.can_plan).toBe(true);
      expect(scoped.rows[0]!.result.teams).toHaveLength(1);
      const shift = (
        await database.asSuperuser((client) =>
          client.query<{ id: string; starts_at: string; ends_at: string }>(
            `select id, starts_at, ends_at from public.staff_shifts
             where society_id = $1 order by starts_at limit 1`,
            [fixture.societyId],
          ),
        )
      ).rows[0]!;
      await database.asRole(
        'authenticated',
        { sub: fixture.users.supervisor },
        (client) =>
          client.query(
            `select public.staff_rota_publish(
            $1, $2, $3, null, 'p71-publish'
          )`,
            [fixture.societyId, fixture.teamId, dates.rows[0]!.week],
          ),
        { commit: true },
      );
      const proposed = await database.asRole(
        'authenticated',
        { sub: fixture.users.supervisor },
        async (client) =>
          (
            await client.query<{ id: string }>(
              `select public.staff_cover_propose(
                 $1, $2, $3, $4, $5, 'Cover the first interval', 'p71-cover'
               ) as id`,
              [
                fixture.societyId,
                shift.id,
                fixture.societyStaff[1],
                shift.starts_at,
                new Date(
                  (Date.parse(shift.starts_at) + Date.parse(shift.ends_at)) / 2,
                ).toISOString(),
              ],
            )
          ).rows[0]!.id,
        { commit: true },
      );
      await database.asRole(
        'authenticated',
        { sub: fixture.users.supervisor },
        (client) =>
          client.query(`select public.staff_cover_confirm($1, $2, $3)`, [
            fixture.societyId,
            proposed,
            'p71-cover-confirm',
          ]),
        { commit: true },
      );
      const partialCover = await database.asSuperuser((client) =>
        client.query<{
          state: string;
          exact_start: boolean;
          exact_end: boolean;
        }>(
          `select state,
                  starts_at = $2::timestamptz as exact_start,
                  ends_at = $3::timestamptz as exact_end
           from public.staff_cover_links where id = $1`,
          [
            proposed,
            shift.starts_at,
            new Date(
              (Date.parse(shift.starts_at) + Date.parse(shift.ends_at)) / 2,
            ).toISOString(),
          ],
        ),
      );
      expect(partialCover.rows[0]).toEqual({
        state: 'confirmed',
        exact_start: true,
        exact_end: true,
      });
    } finally {
      await database.drop();
    }
  });

  it('locks signed statements and keeps personal Staff push defaults', async () => {
    const { database, fixture } = await createFixture();
    try {
      const previousMonth = new Date();
      previousMonth.setUTCDate(1);
      previousMonth.setUTCMonth(previousMonth.getUTCMonth() - 1);
      const month = previousMonth.toISOString().slice(0, 10);
      const shiftId = await database.asSuperuser(
        async (client) =>
          (
            await client.query<{ id: string }>(
              `insert into public.staff_shifts (
               society_id, staff_id, team_id, source, slot_key, original_date,
               starts_at, ends_at, state, created_by
             ) values (
               $1, $2, $3, 'relief', 'signed-test-' || gen_random_uuid(),
               $4, ($4::date + time '08:00') at time zone 'Asia/Kolkata',
               ($4::date + time '16:00') at time zone 'Asia/Kolkata',
               'planned', $5
             ) returning id`,
              [
                fixture.societyId,
                fixture.societyStaff[0],
                fixture.teamId,
                month,
                fixture.users.admin,
              ],
            )
          ).rows[0]!.id,
      );
      const contractId = await database.asSuperuser(async (client) => {
        const vendorId = (
          await client.query<{ id: string }>(
            `insert into public.vendors (
               society_id, name, category, client_request_id, created_by
             ) values ($1, 'Synthetic Agency', 'staffing', gen_random_uuid(), $2)
             returning id`,
            [fixture.societyId, fixture.users.admin],
          )
        ).rows[0]!.id;
        const id = (
          await client.query<{ id: string }>(
            `insert into public.vendor_contracts (
               society_id, vendor_id, scope, start_date, end_date,
               annual_value_paise, payment_frequency, client_request_id,
               created_by, updated_by
             ) values (
               $1, $2, 'Security staff', date_trunc('year', current_date)::date,
               (date_trunc('year', current_date)::date + interval '1 year - 1 day')::date,
               1200000, 'monthly', gen_random_uuid(), $3, $3
             ) returning id`,
            [fixture.societyId, vendorId, fixture.users.admin],
          )
        ).rows[0]!.id;
        await client.query(
          `update public.staff_shifts set vendor_contract_id = $2 where id = $1`,
          [shiftId, id],
        );
        await client.query(
          `insert into public.vendor_staff_day_checks (
             society_id, contract_id, month, sanctioned_days, actual_days,
             contracted_amount_paise, client_request_id, created_by, updated_by
           ) values ($1, $2, $3, 26, 1, 1200000, gen_random_uuid(), $4, $4)`,
          [fixture.societyId, id, month, fixture.users.admin],
        );
        return id;
      });
      await database.asRole(
        'authenticated',
        { sub: fixture.users.admin },
        (client) =>
          client.query(
            `select public.staff_shift_mark_cover(
               $1, $2, 'present',
               ($3::date + time '08:00') at time zone 'Asia/Kolkata',
               ($3::date + time '16:00') at time zone 'Asia/Kolkata',
               'Recorded for synthetic test', 'p71-mark'
             )`,
            [fixture.societyId, shiftId, month],
          ),
        { commit: true },
      );
      const days: string[] = [];
      const cursor = new Date(`${month}T00:00:00Z`);
      const last = new Date(cursor);
      last.setUTCMonth(last.getUTCMonth() + 1);
      while (cursor < last) {
        days.push(cursor.toISOString().slice(0, 10));
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
      await database.asRole(
        'authenticated',
        { sub: fixture.users.admin },
        async (client) => {
          await client.query(
            `select public.staff_no_work_expected_save(
               $1, $2, $3::date[], 'No scheduled work in this synthetic month', 'p71-no-work-1'
             )`,
            [fixture.societyId, fixture.societyStaff[0], days.slice(1)],
          );
          await client.query(
            `select public.staff_no_work_expected_save(
               $1, $2, $3::date[], 'No scheduled work in this synthetic month', 'p71-no-work-2'
             )`,
            [fixture.societyId, fixture.societyStaff[1], days],
          );
        },
        { commit: true },
      );
      const review = await database.asRole(
        'authenticated',
        { sub: fixture.users.admin },
        (client) =>
          client.query<{ result: { missing_shifts: unknown[] } }>(
            `select public.staff_month_review($1, $2) as result`,
            [fixture.societyId, month],
          ),
      );
      expect(review.rows[0]!.result.missing_shifts).toEqual([]);
      const versionId = await database.asRole(
        'authenticated',
        { sub: fixture.users.admin },
        async (client) =>
          (
            await client.query<{ id: string }>(
              `select public.staff_month_sign($1, $2, 'p71-sign') as id`,
              [fixture.societyId, month],
            )
          ).rows[0]!.id,
        { commit: true },
      );
      const statement = await database.asRole(
        'authenticated',
        { sub: fixture.users.admin },
        (client) =>
          client.query<{ result: unknown[] }>(
            `select public.staff_statement_export_rows($1, $2) as result`,
            [fixture.societyId, versionId],
          ),
      );
      expect(statement.rows[0]!.result).toHaveLength(1);
      const comparison = await database.asRole(
        'authenticated',
        { sub: fixture.users.admin },
        (client) =>
          client.query<{
            result: {
              worker_days: number;
              attended_shifts: number;
              comparison_only: boolean;
            };
          }>(`select public.vendor_attendance_compare($1, $2, $3) as result`, [
            fixture.societyId,
            contractId,
            month,
          ]),
      );
      expect(comparison.rows[0]!.result).toMatchObject({
        worker_days: 1,
        attended_shifts: 1,
        comparison_only: true,
      });
      await database.asRole(
        'authenticated',
        { sub: fixture.users.admin },
        (client) =>
          client.query(
            `select public.staff_month_reopen($1, $2, 'Correction found', 'p71-reopen')`,
            [fixture.societyId, versionId],
          ),
        { commit: true },
      );
      const reopened = await database.asSuperuser((client) =>
        client.query<{ status: string; signed_at: string | null }>(
          `select status, signed_at from public.staff_month_versions where id = $1`,
          [versionId],
        ),
      );
      expect(reopened.rows[0]).toMatchObject({ status: 'reopened' });
      expect(reopened.rows[0]!.signed_at).not.toBeNull();

      const defaultTopics = await database.asRole(
        'authenticated',
        { sub: fixture.users.residentA },
        (client) =>
          client.query<{ result: { topic: string; push_enabled: boolean }[] }>(
            `select public.notifications_staff_topics($1) as result`,
            [fixture.societyId],
          ),
      );
      expect(defaultTopics.rows[0]!.result).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            topic: 'staff_helper_visit',
            push_enabled: true,
          }),
        ]),
      );
      await database.asRole(
        'authenticated',
        { sub: fixture.users.residentA },
        (client) =>
          client.query(
            `select public.notifications_set_staff_push(
               $1, 'staff_helper_visit', false, 'p71-alert-off'
             )`,
            [fixture.societyId],
          ),
        { commit: true },
      );
      const notificationId = await database.asSuperuser(
        async (client) =>
          (
            await client.query<{ id: string }>(
              `select private.create_notification(
               $1, $2, 'staff_helper_arrival', 'Helper arrived',
               'Open Staff.', null, null, 'p71-alert'
             ) as id`,
              [fixture.societyId, fixture.users.residentA],
            )
          ).rows[0]!.id,
      );
      const allowed = await database.asRole('service_role', null, (client) =>
        client.query<{ allowed: boolean }>(
          `select public.staff_push_allowed($1) as allowed`,
          [notificationId],
        ),
      );
      expect(allowed.rows[0]!.allowed).toBe(false);
    } finally {
      await database.drop();
    }
  });
});
