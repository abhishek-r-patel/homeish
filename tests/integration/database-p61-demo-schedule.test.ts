// Verify P61 developer schedule authorization, daily claim and result recording.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database P61 demo schedule', () => {
  it('saves schedule through developer MFA and claims a reset only once per India date', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const developerId = await newAuthUser(
          client,
          'p61-schedule@example.test',
        );
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, $3)`,
          [developerId, 'p61-schedule@example.test', 'P61 Schedule Developer'],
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
        return { developerId, sessionId };
      });

      const claims = {
        aal: 'aal2',
        session_id: fixture.sessionId,
        sub: fixture.developerId,
      };
      const settings = await database.asRole(
        'authenticated',
        claims,
        (client) =>
          client.query<{ settings: Record<string, unknown> }>(
            'select public.developer_demo_settings_get() as settings',
          ),
      );
      expect(settings.rows[0]!.settings).toMatchObject({
        scheduleEnabled: true,
        scheduleWeekdays: [1],
      });

      await database.asRole(
        'authenticated',
        claims,
        (client) =>
          client.query(
            'select public.developer_demo_settings_save($1, $2, $3)',
            [true, [1, 3, 5], 'p61-schedule-save'],
          ),
        { commit: true },
      );

      const denied = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.developerId },
          (client) =>
            client.query(
              'select public.developer_demo_settings_save($1, $2, $3)',
              [true, [1], 'p61-schedule-no-mfa'],
            ),
        ),
      );
      expect(denied.code).toBe('42501');

      const day = (
        await database.asSuperuser((client) =>
          client.query<{ day: number; runDate: string }>(`
            select
              extract(isodow from clock_timestamp() at time zone 'Asia/Kolkata')::integer as day,
              (clock_timestamp() at time zone 'Asia/Kolkata')::date::text as "runDate"
          `),
        )
      ).rows[0]!;
      await database.asSuperuser((client) =>
        client.query(
          'update public.demo_settings set schedule_weekdays = ARRAY[$1]::smallint[]',
          [day.day],
        ),
      );

      const firstClaim = await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query<{ claimed: boolean }>(
            'select public.demo_scheduled_reset_claim($1, $2) as claimed',
            [day.runDate, 'p61-schedule-claim'],
          ),
        { commit: true },
      );
      const duplicateClaim = await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query<{ claimed: boolean }>(
            'select public.demo_scheduled_reset_claim($1, $2) as claimed',
            [day.runDate, 'p61-schedule-claim-duplicate'],
          ),
        { commit: true },
      );
      expect(firstClaim.rows[0]?.claimed).toBe(true);
      expect(duplicateClaim.rows[0]?.claimed).toBe(false);

      await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query('select public.demo_reset_lock_acquire($1)', [
            'p61-lock-first',
          ]),
        { commit: true },
      );
      expect(
        (
          await dbError(
            database.asRole(
              'service_role',
              { role: 'service_role' },
              (client) =>
                client.query('select public.demo_reset_lock_acquire($1)', [
                  'p61-lock-second',
                ]),
              { commit: true },
            ),
          )
        ).code,
      ).toBe('55000');
      await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query('select public.demo_reset_lock_release($1)', [
            'p61-lock-first',
          ]),
        { commit: true },
      );

      await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query(
            'select public.demo_reset_record_result($1, $2, $3, $4)',
            [
              day.runDate,
              'succeeded',
              'Synthetic scheduled reset completed.',
              'p61-schedule-claim',
            ],
          ),
        { commit: true },
      );
      const saved = await database.asRole('authenticated', claims, (client) =>
        client.query<{ settings: Record<string, unknown> }>(
          'select public.developer_demo_settings_get() as settings',
        ),
      );
      expect(saved.rows[0]!.settings).toMatchObject({
        scheduleWeekdays: [day.day],
        lastRunResult: 'succeeded',
        lastRunMessage: 'Synthetic scheduled reset completed.',
      });
    } finally {
      await database.drop();
    }
  });
});
