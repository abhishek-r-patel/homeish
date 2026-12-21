// Verify same-asset incident links, outage restoration and distinct manual cost evidence.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database asset incidents', () => {
  it('records repeat incidents and restores service without posting money', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const admin = await newAuthUser(
          client,
          'asset-incident-admin@example.test',
        );
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, 'Incident Admin')`,
          [admin, 'asset-incident-admin@example.test'],
        );
        const societyId = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('Incident Society', $1) returning id`,
            [admin],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.memberships
             (society_id, user_id, roles, status)
           values ($1, $2, ARRAY['admin']::text[], 'active')`,
          [societyId, admin],
        );
        await client.query(
          `insert into public.module_configs
             (society_id, module_key, enabled, settings)
           values ($1, 'core', true, '{}'::jsonb),
                  ($1, 'asset', true, '{}'::jsonb)`,
          [societyId],
        );
        const categoryId = (
          await client.query<{ id: string }>(
            `insert into public.asset_categories
               (society_id, name, client_request_id, created_by, updated_by)
             values ($1, 'Lifts', $2, $3, $3)
             returning id`,
            [societyId, randomUUID(), admin],
          )
        ).rows[0]!.id;
        const assetId = (
          await client.query<{ id: string }>(
            `insert into public.assets
               (society_id, category_id, name, location, status,
                client_request_id, created_by, updated_by)
             values ($1, $2, 'Lift A', 'Tower A', 'active', $3, $4, $4)
             returning id`,
            [societyId, categoryId, randomUUID(), admin],
          )
        ).rows[0]!.id;
        const maintenanceId = (
          await client.query<{ id: string }>(
            `insert into public.asset_maintenance_entries
               (society_id, asset_id, performed_on, description, cost_paise,
                done_by, client_request_id, created_by)
             values ($1, $2, current_date, 'Replaced relay', 250000,
                     'Lift vendor', $3, $4)
             returning id`,
            [societyId, assetId, randomUUID(), admin],
          )
        ).rows[0]!.id;
        return { admin, societyId, assetId, maintenanceId };
      });
      const call = (sql: string, params: unknown[]) =>
        database.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) => client.query(sql, params),
          { commit: true },
        );
      const startedAt = '2026-12-17T10:00:00+05:30';
      const first = (
        await call(
          `select public.asset_incident_record(
             $1, $2, 'Lift stopped on floor 3.', $3, null, 'defect',
             $4, 7500000, '2026-12-17', $5, 'incident-one'
           ) as result`,
          [
            fixture.societyId,
            fixture.assetId,
            startedAt,
            fixture.maintenanceId,
            randomUUID(),
          ],
        )
      ).rows[0]!.result as { id: string; restored_at: string | null };
      expect(first.restored_at).toBeNull();
      await call(
        `select public.asset_incident_restore(
           $1, $2, '2026-12-17T12:00:00+05:30', 'incident-restore'
         )`,
        [fixture.societyId, first.id],
      );
      const repeat = (
        await call(
          `select public.asset_incident_record(
             $1, $2, 'Same relay fault returned.', $3, $4, 'repeat',
             $5, null, null, $6, 'incident-repeat'
           ) as result`,
          [
            fixture.societyId,
            fixture.assetId,
            '2026-12-18T09:00:00+05:30',
            first.id,
            fixture.maintenanceId,
            randomUUID(),
          ],
        )
      ).rows[0]!.result as { id: string; revisit_of_id: string };
      expect(repeat.revisit_of_id).toBe(first.id);
      await expect(
        dbError(
          call(
            `select public.asset_incident_record(
               $1, $2, 'Unrelated repeat.', $3, $4, 'repeat',
               null, null, null, $5, 'incident-wrong-asset'
             )`,
            [
              fixture.societyId,
              randomUUID(),
              '2026-12-18T09:00:00+05:30',
              first.id,
              randomUUID(),
            ],
          ),
        ),
      ).resolves.toMatchObject({ code: 'P0002' });
      const costs = await database.asSuperuser((client) =>
        client.query(
          `select count(distinct incident.maintenance_entry_id)::integer as total
           from public.asset_incidents incident
           where incident.society_id = $1 and incident.asset_id = $2`,
          [fixture.societyId, fixture.assetId],
        ),
      );
      expect(costs.rows[0]!.total).toBe(1);
      const history = (
        await call(`select public.asset_incidents_get($1, $2) as result`, [
          fixture.societyId,
          fixture.assetId,
        ])
      ).rows[0]!.result as {
        incidents: unknown[];
        downtime_seconds: number;
        linked_cost_paise: number;
      };
      expect(history.incidents).toHaveLength(2);
      expect(history.downtime_seconds).toBeGreaterThanOrEqual(7200);
      expect(history.linked_cost_paise).toBe(250000);
    } finally {
      await database.drop();
    }
  });
});
