// Verify version-bound acknowledgement, replacement and continuing occupancy rules.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database notice acknowledgements', () => {
  it('binds answers to one frozen version and continuing qualifying access', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const admin = await newAuthUser(
          client,
          'notice-ack-admin@example.test',
        );
        const resident = await newAuthUser(
          client,
          'notice-ack-resident@example.test',
        );
        const lateResident = await newAuthUser(
          client,
          'notice-ack-late@example.test',
        );
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, 'Notice Admin'),
                  ($3, $4, 'Notice Resident'),
                  ($5, $6, 'Late Resident')`,
          [
            admin,
            'notice-ack-admin@example.test',
            resident,
            'notice-ack-resident@example.test',
            lateResident,
            'notice-ack-late@example.test',
          ],
        );
        const society = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('Acknowledgement Society', $1) returning id`,
            [admin],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.module_configs
             (society_id, module_key, enabled, settings)
           values ($1, 'core', true, '{}'::jsonb),
                  ($1, 'notice', true, '{}'::jsonb)`,
          [society],
        );
        const memberships = (
          await client.query<{ id: string; user_id: string }>(
            `insert into public.memberships
               (society_id, user_id, roles, status)
             values ($1, $2, ARRAY['admin']::text[], 'active'),
                    ($1, $3, ARRAY['resident']::text[], 'active'),
                    ($1, $4, ARRAY['resident']::text[], 'active')
             returning id, user_id`,
            [society, admin, resident, lateResident],
          )
        ).rows;
        const residentMembership = memberships.find(
          (row) => row.user_id === resident,
        )!.id;
        const block = (
          await client.query<{ id: string }>(
            `insert into public.blocks (society_id, name, created_by)
             values ($1, 'A', $2) returning id`,
            [society, admin],
          )
        ).rows[0]!.id;
        const units = (
          await client.query<{ id: string; number: string }>(
            `insert into public.units
               (society_id, block_id, number, created_by)
             values ($1, $2, '101', $3), ($1, $2, '102', $3)
             returning id, number`,
            [society, block, admin],
          )
        ).rows.sort((left, right) => left.number.localeCompare(right.number));
        const occupants = (
          await client.query<{ id: string }>(
            `insert into public.unit_occupants
               (society_id, unit_id, membership_id, relationship, is_primary,
                status, created_by)
             values ($1, $2, $3, 'owner', true, 'active', $4),
                    ($1, $5, $3, 'owner', false, 'active', $4)
             returning id`,
            [society, units[0]!.id, residentMembership, admin, units[1]!.id],
          )
        ).rows;
        return {
          admin,
          resident,
          lateResident,
          society,
          occupantIds: occupants.map(({ id }) => id),
        };
      });
      const asUser = (user: string, query: string, params: unknown[]) =>
        database.asRole(
          'authenticated',
          { sub: user },
          (client) => client.query(query, params),
          { commit: true },
        );
      const created = (
        await asUser(
          fixture.admin,
          `select public.notice_create(
             $1, 'Tank cleaning', 'Work is on Sunday.',
             'टंकी सफाई', 'रविवार को काम होगा।', 'all', ARRAY[]::uuid[],
             false, null, null, true, $2, 'notice-ack-test'
           ) as result`,
          [fixture.society, randomUUID()],
        )
      ).rows[0]!.result as {
        id: string;
        active_version_id: string;
        acknowledgement_status: string;
      };
      expect(created.acknowledgement_status).toBe('not_applicable');
      const residentView = (
        await asUser(
          fixture.resident,
          `select public.notice_get($1, $2) as result`,
          [fixture.society, created.id],
        )
      ).rows[0]!.result as {
        active_version_id: string;
        acknowledgement_status: string;
        title_hi: string;
      };
      expect(residentView).toMatchObject({
        active_version_id: created.active_version_id,
        acknowledgement_status: 'outstanding',
        title_hi: 'टंकी सफाई',
      });

      const acknowledged = (
        await asUser(
          fixture.resident,
          `select public.notice_acknowledge($1, $2, $3, $4) as result`,
          [
            fixture.society,
            created.id,
            created.active_version_id,
            'notice-ack-now',
          ],
        )
      ).rows[0]!.result as {
        acknowledgement_status: string;
        acknowledged_at: string;
      };
      expect(acknowledged.acknowledgement_status).toBe('acknowledged');
      const replay = (
        await asUser(
          fixture.resident,
          `select public.notice_acknowledge($1, $2, $3, $4) as result`,
          [
            fixture.society,
            created.id,
            created.active_version_id,
            'notice-ack-repeat',
          ],
        )
      ).rows[0]!.result as { acknowledged_at: string };
      expect(replay.acknowledged_at).toBe(acknowledged.acknowledged_at);

      const versionState = await database.asSuperuser((client) =>
        client.query(
          `select version_id
           from public.notice_recipients
           where society_id = $1 and user_id = $2`,
          [fixture.society, fixture.resident],
        ),
      );
      expect(versionState.rows).toHaveLength(1);
      const qualifyingOccupancies = await database.asSuperuser((client) =>
        client.query(
          `select count(*)::integer as total
           from public.notice_recipient_occupancies
           where society_id = $1
             and recipient_id in (
               select id from public.notice_recipients
               where society_id = $1 and user_id = $2
             )`,
          [fixture.society, fixture.resident],
        ),
      );
      expect(qualifyingOccupancies.rows[0]!.total).toBe(2);

      const originalVersion = created.active_version_id;
      const updated = (
        await asUser(
          fixture.admin,
          `select public.notice_update(
             $1, $2, 'Tank cleaning moved', 'Work is on Monday.',
             'टंकी सफाई बदली', 'सोमवार को काम होगा।', 'all', ARRAY[]::uuid[],
             null, null, true, $3, 'notice-ack-update'
           ) as result`,
          [
            fixture.society,
            created.id,
            (
              await asUser(
                fixture.admin,
                `select updated_at::text as updated_at from public.notices
                 where society_id = $1 and id = $2`,
                [fixture.society, created.id],
              )
            ).rows[0]!.updated_at,
          ],
        )
      ).rows[0]!.result as { active_version_id: string };
      expect(updated.active_version_id).not.toBe(originalVersion);
      await expect(
        dbError(
          asUser(
            fixture.resident,
            `select public.notice_acknowledge($1, $2, $3, $4)`,
            [fixture.society, created.id, originalVersion, 'stale'],
          ),
        ),
      ).resolves.toMatchObject({ code: '23505' });

      await database.asSuperuser((client) =>
        client.query(
          `update public.unit_occupants
           set status = 'ended'
           where id = any($1::uuid[])`,
          [fixture.occupantIds],
        ),
      );
      await expect(
        dbError(
          asUser(
            fixture.resident,
            `select public.notice_acknowledge($1, $2, $3, $4)`,
            [fixture.society, created.id, updated.active_version_id, 'ended'],
          ),
        ),
      ).resolves.toMatchObject({ code: '42501' });
      const lateView = (
        await asUser(
          fixture.lateResident,
          `select public.notice_get($1, $2) as result`,
          [fixture.society, created.id],
        )
      ).rows[0]!.result as { acknowledgement_status: string };
      expect(lateView.acknowledgement_status).toBe('not_required');
    } finally {
      await database.drop();
    }
  });
});
