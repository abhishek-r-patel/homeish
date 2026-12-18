// Verify the gate briefing separates counts from named access.
import { describe, expect, it } from 'vitest';
import { createTestDatabase, hasDatabase } from './support/database';
import { createDeliveryCustodyFixture } from './support/delivery-custody';

describe.skipIf(!hasDatabase)('database gate briefing', () => {
  it('hides names and pass codes unless the verified guard has named access', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const result = await createDeliveryCustodyFixture(client);
        await client.query(
          `insert into public.module_configs (
             society_id, module_key, enabled, settings
           ) values ($1, 'visitor', true, '{}'::jsonb)`,
          [result.societyId],
        );
        await client.query(
          `insert into public.visitor_pre_approvals (
             society_id, created_by, unit_id, visitor_name,
             valid_from, valid_to, code
           ) values (
             $1, $2, $3, 'Synthetic Guest',
             now() - interval '5 minutes', now() + interval '1 hour', '012345'
           )`,
          [result.societyId, result.residentId, result.unitId],
        );
        await client.query(
          `insert into public.delivery_pre_announcements (
             society_id, created_by, unit_id, platform,
             expected_from, expected_to, client_request_id
           ) values (
             $1, $2, $3, 'Synthetic Platform',
             now() + interval '2 hours', now() + interval '3 hours',
             gen_random_uuid()
           )`,
          [result.societyId, result.residentId, result.unitId],
        );
        return result;
      });
      const countsOnly = await database.asRole('service_role', null, (client) =>
        client.query<{ result: { arrivals: unknown[]; counts: object } }>(
          `select public.gate_shift_briefing(
               $1, $2, $3, false, now()
             ) as result`,
          [fixture.guardId, fixture.societyId, fixture.guardRosterId],
        ),
      );
      expect(countsOnly.rows[0]?.result.arrivals).toEqual([]);
      const named = await database.asRole('service_role', null, (client) =>
        client.query<{ result: { arrivals: { name: string }[] } }>(
          `select public.gate_shift_briefing(
               $1, $2, $3, true, now()
             ) as result`,
          [fixture.guardId, fixture.societyId, fixture.guardRosterId],
        ),
      );
      expect(
        named.rows[0]?.result.arrivals.map((arrival) => arrival.name),
      ).toEqual(
        expect.arrayContaining(['Synthetic Guest', 'Synthetic Platform']),
      );
      expect(JSON.stringify(named.rows[0]?.result)).not.toContain('012345');
    } finally {
      await database.drop();
    }
  });
});
