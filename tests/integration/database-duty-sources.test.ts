// Verify P69 source previews, one-per-source creation, pausing and rearm.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('Core Duties source connections', () => {
  it('connects inspection, contract and inventory facts without copying them', async () => {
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
           values ('Sources Test', $1) returning id`,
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
        await client.query(
          `insert into public.module_configs (
             society_id, module_key, enabled, settings
           ) values
             ($1, 'service_request', true, '{}'::jsonb),
             ($1, 'amc', true, '{}'::jsonb),
             ($1, 'housekeeping', true, '{}'::jsonb)`,
          [societyId],
        );
        await client.query(
          `insert into public.duty_settings (
             society_id, enabled, created_by, updated_by
           ) values ($1, true, $2, $2)`,
          [societyId, admin],
        );
        const point = await client.query<{ id: string }>(
          `insert into public.service_request_inspection_points (
             society_id, name, sort_order, active, created_by
           ) values ($1, 'Lobby', 1, true, $2) returning id`,
          [societyId, admin],
        );
        await client.query(
          `insert into public.service_request_round_checks (
             society_id, point_id, check_date, result, note,
             checked_by, client_request_id
           ) values (
             $1, $2, current_date, 'issue', 'Water stain',
             $3, gen_random_uuid()
           )`,
          [societyId, point.rows[0]!.id, admin],
        );
        await client.query(
          `insert into public.amc_contracts (
             society_id, asset_label, vendor_name, vendor_contact,
             start_date, end_date, cost_paise, payment_terms,
             visit_frequency, created_by, updated_by, client_request_id
           ) values (
             $1, 'Lift', 'Lift Co', 'Synthetic',
             current_date - 300, current_date + 20, 100000,
             'Monthly', 'Quarterly', $2, $2, gen_random_uuid()
           )`,
          [societyId, admin],
        );
        await client.query(
          `insert into public.housekeeping_items (
             society_id, name, unit_of_measure, category,
             minimum_stock, active, created_by, updated_by
           ) values (
             $1, 'Cleaning solution', 'bottle', 'cleaning',
             1, true, $2, $2
           )`,
          [societyId, admin],
        );
        return {
          societyId,
          admin,
          workerMembership,
          reviewerMembership,
        };
      });

      for (const sourceKind of [
        'inspection',
        'contract',
        'inventory',
      ] as const) {
        const preview = await database.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query<{ result: { matches: number } }>(
              `select public.duties_source_preview(
                 $1, $2, true, now()
               ) as result`,
              [fixture.societyId, sourceKind],
            ),
        );
        expect(preview.rows[0]?.result.matches).toBe(1);

        await database.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query(
              `select public.duties_source_rule_save(
                 $1, $2, true, true, 30, 7, 1, 'membership', $3,
                 null, null, $4, 'manual', 'none', 'review', 0, $5
               )`,
              [
                fixture.societyId,
                sourceKind,
                fixture.workerMembership,
                fixture.reviewerMembership,
                `4f05ab7e-17d6-4d74-8a8b-3b37304c86${sourceKind.length}x`.slice(
                  0,
                  36,
                ),
              ],
            ),
          { commit: true },
        );
        const reconciled = await database.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query<{ result: { created: number } }>(
              'select public.duties_source_reconcile($1, $2, 200) as result',
              [fixture.societyId, sourceKind],
            ),
          { commit: true },
        );
        expect(reconciled.rows[0]?.result.created).toBe(1);
        const repeated = await database.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query<{ result: { created: number } }>(
              'select public.duties_source_reconcile($1, $2, 200) as result',
              [fixture.societyId, sourceKind],
            ),
          { commit: true },
        );
        expect(repeated.rows[0]?.result.created).toBe(0);
      }

      const state = await database.asSuperuser((client) =>
        client.query<{
          source_kind: string;
          source_id: string;
          series_id: string;
        }>(
          `select source_kind, source_id, duty_series_id::text as series_id
           from public.duty_source_state
           where society_id = $1
           order by source_kind`,
          [fixture.societyId],
        ),
      );
      expect(state.rows).toHaveLength(3);
      const series = await database.asSuperuser((client) =>
        client.query<{ source_kind: string; title: string }>(
          `select source_kind, title
           from public.duty_series
           where society_id = $1 and source_kind is not null
           order by source_kind`,
          [fixture.societyId],
        ),
      );
      expect(series.rows.map((row) => row.title)).toEqual([
        'Review a maintenance contract',
        'Follow up an inspection issue',
        'Follow up low inventory',
      ]);

      const inventory = await database.asSuperuser((client) =>
        client.query<{ id: string }>(
          `select id from public.housekeeping_items
           where society_id = $1 and name = 'Cleaning solution'`,
          [fixture.societyId],
        ),
      );
      await database.asSuperuser((client) =>
        client.query(
          `insert into public.housekeeping_transactions (
             society_id, item_id, kind, quantity, effective_date,
             purpose, created_by, client_request_id
           ) values ($1, $2, 'in', 2, current_date, null, $3, gen_random_uuid())`,
          [fixture.societyId, inventory.rows[0]!.id, fixture.admin],
        ),
      );
      await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query(
            `select public.duties_source_reconcile(
               $1, 'inventory', 200
             )`,
            [fixture.societyId],
          ),
        { commit: true },
      );
      await database.asSuperuser((client) =>
        client.query(
          `insert into public.housekeeping_transactions (
             society_id, item_id, kind, quantity, effective_date,
             purpose, created_by, client_request_id
           ) values (
             $1, $2, 'out', -2, current_date,
             'Observed use', $3, gen_random_uuid()
           )`,
          [fixture.societyId, inventory.rows[0]!.id, fixture.admin],
        ),
      );
      const rearmed = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query<{ result: { created: number } }>(
            `select public.duties_source_reconcile(
               $1, 'inventory', 200
             ) as result`,
            [fixture.societyId],
          ),
        { commit: true },
      );
      expect(rearmed.rows[0]?.result.created).toBe(1);

      await database.asSuperuser((client) =>
        client.query(
          `update public.module_configs
           set enabled = false
           where society_id = $1 and module_key = 'service_request'`,
          [fixture.societyId],
        ),
      );
      const paused = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query<{ result: { enabled: boolean } }>(
            `select public.duties_source_reconcile(
               $1, 'inspection', 200
             ) as result`,
            [fixture.societyId],
          ),
        { commit: true },
      );
      expect(paused.rows[0]?.result.enabled).toBe(false);
      const inspectionState = await database.asSuperuser((client) =>
        client.query<{ paused: boolean }>(
          `select paused
           from public.duty_source_state
           where society_id = $1 and source_kind = 'inspection'`,
          [fixture.societyId],
        ),
      );
      expect(inspectionState.rows[0]?.paused).toBe(true);
      const visibleInspection = await database.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query<{ rows: Array<{ source_kind: string }> }>(
            `select public.duties_list(
               $1, 'upcoming', current_date - 365, current_date + 365, 100
             ) as rows`,
            [fixture.societyId],
          ),
      );
      expect(
        visibleInspection.rows[0]?.rows.filter(
          (row) => row.source_kind === 'inspection',
        ),
      ).toEqual([]);
    } finally {
      await database.drop();
    }
  });
});
