// Verify P61 reserved Try-as accounts, demo restrictions and notification boundary.
import { describe, expect, it } from 'vitest';
import { createTestDatabase, dbError, hasDatabase } from './support/database';

describe.skipIf(!hasDatabase)('database P61 demo Try as', () => {
  it('resolves only the six approved reserved roles on demo societies', async () => {
    const database = await createTestDatabase();
    try {
      await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query('select public.demo_seed_apply($1, $2)', [
            '2026-12-02',
            'p61-try-as-seed',
          ]),
        { commit: true },
      );

      const expected = [
        ['admin', 'admin.green-meadows', '/admin'],
        ['committee', 'committee-1.green-meadows', '/admin'],
        ['resident_owner', 'resident-owner.green-meadows', '/home'],
        ['tenant', 'tenant.green-meadows', '/home'],
        ['guard', 'guard-1.green-meadows', '/guard'],
        [
          'housekeeping_supervisor',
          'housekeeping.green-meadows',
          '/housekeeping',
        ],
      ] as const;
      for (const [role, emailLocal, destination] of expected) {
        const result = await database.asRole(
          'service_role',
          { role: 'service_role' },
          (client) =>
            client.query<{ account: Record<string, unknown> }>(
              'select public.demo_try_as_account($1, $2, $3) as account',
              [role, 'green-meadows', `p61-try-${role}`],
            ),
          { commit: true },
        );
        expect(result.rows[0]!.account).toMatchObject({
          destination,
          email: `${emailLocal}@demo.homeish.invalid`,
        });
      }

      const audit = await database.asSuperuser((client) =>
        client.query<{ count: number }>(`
          select count(*)::integer
          from public.audit_logs
          where action = 'demo.try_as'
            and society_id is null
        `),
      );
      expect(audit.rows[0]?.count).toBe(6);

      expect(
        (
          await dbError(
            database.asRole('anon', { role: 'anon' }, (client) =>
              client.query('select public.demo_try_as_account($1, $2, $3)', [
                'admin',
                'green-meadows',
                'denied-role',
              ]),
            ),
          )
        ).code,
      ).toBe('42501');
      expect(
        (
          await dbError(
            database.asRole(
              'service_role',
              { role: 'service_role' },
              (client) =>
                client.query('select public.demo_try_as_account($1, $2, $3)', [
                  'developer',
                  'green-meadows',
                  'bad-role',
                ]),
            ),
          )
        ).code,
      ).toBe('22023');
    } finally {
      await database.drop();
    }
  });

  it('blocks account mutation and suppresses demo push notifications', async () => {
    const database = await createTestDatabase();
    try {
      await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query('select public.demo_seed_apply($1, $2)', [
            '2026-12-02',
            'p61-try-restrictions-seed',
          ]),
        { commit: true },
      );
      const fixture = await database.asSuperuser((client) =>
        client.query<{
          membershipId: string;
          societyId: string;
          userId: string;
        }>(`
          select
            membership.id as "membershipId",
            society.id as "societyId",
            profile.id as "userId"
          from public.profiles as profile
          join public.memberships as membership on membership.user_id = profile.id
          join public.societies as society on society.id = membership.society_id
          where society.is_demo
            and profile.email =
              'resident-owner.green-meadows@demo.homeish.invalid'::extensions.citext
        `),
      );
      const account = fixture.rows[0]!;

      expect(
        (
          await dbError(
            database.asDeployment((client) =>
              client.query(
                'update public.profiles set email = $2 where id = $1',
                [account.userId, 'changed.green-meadows@demo.homeish.invalid'],
              ),
            ),
          )
        ).code,
      ).toBe('42501');
      expect(
        (
          await dbError(
            database.asDeployment((client) =>
              client.query(
                `update public.memberships
                 set status = 'deactivated'
                 where id = $1`,
                [account.membershipId],
              ),
            ),
          )
        ).code,
      ).toBe('42501');
      expect(
        (
          await dbError(
            database.asDeployment((client) =>
              client.query('delete from public.memberships where id = $1', [
                account.membershipId,
              ]),
            ),
          )
        ).code,
      ).toBe('42501');
      expect(
        (
          await dbError(
            database.asDeployment((client) =>
              client.query('delete from auth.users where id = $1', [
                account.userId,
              ]),
            ),
          )
        ).code,
      ).toBe('42501');

      const nextReset = await database.asRole(
        'authenticated',
        { role: 'authenticated', sub: account.userId },
        (client) =>
          client.query<{ nextReset: Date | string }>(
            'select public.demo_next_reset_get($1) as "nextReset"',
            [account.societyId],
          ),
      );
      expect(String(nextReset.rows[0]!.nextReset)).toContain('2026');

      const notificationId = await database.asDeployment(async (client) => {
        const id = (
          await client.query<{ id: string }>(
            `insert into public.notifications
               (society_id, user_id, type, title, body)
             values ($1, $2, 'visitor', 'Demo', 'Made up')
             returning id`,
            [account.societyId, account.userId],
          )
        ).rows[0]!.id;
        return id;
      });
      const allowed = await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query<{ allowed: boolean }>(
            'select public.demo_notification_allowed($1) as allowed',
            [notificationId],
          ),
      );
      expect(allowed.rows[0]!.allowed).toBe(false);
    } finally {
      await database.drop();
    }
  });
});
