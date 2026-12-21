// Verify the gate briefing separates counts from named access.
import { describe, expect, it } from 'vitest';
import { createTestDatabase, hasDatabase } from './support/database';
import { createDeliveryCustodyFixture } from './support/delivery-custody';

// A fixed IST morning keeps both arrivals inside the briefing's same-day window.
const briefingAt = '2030-06-15T10:00:00+05:30';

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
             $4::timestamptz - interval '5 minutes',
             $4::timestamptz + interval '1 hour', '012345'
           )`,
          [result.societyId, result.residentId, result.unitId, briefingAt],
        );
        await client.query(
          `insert into public.delivery_pre_announcements (
             society_id, created_by, unit_id, platform,
             expected_from, expected_to, client_request_id
           ) values (
             $1, $2, $3, 'Synthetic Platform',
             $4::timestamptz + interval '2 hours',
             $4::timestamptz + interval '3 hours',
             gen_random_uuid()
           )`,
          [result.societyId, result.residentId, result.unitId, briefingAt],
        );
        return result;
      });
      const countsOnly = await database.asRole('service_role', null, (client) =>
        client.query<{ result: { arrivals: unknown[]; counts: object } }>(
          `select public.gate_shift_briefing(
               $1, $2, $3, false, $4::timestamptz
             ) as result`,
          [
            fixture.guardId,
            fixture.societyId,
            fixture.guardRosterId,
            briefingAt,
          ],
        ),
      );
      expect(countsOnly.rows[0]?.result.arrivals).toEqual([]);
      const named = await database.asRole('service_role', null, (client) =>
        client.query<{ result: { arrivals: { name: string }[] } }>(
          `select public.gate_shift_briefing(
               $1, $2, $3, true, $4::timestamptz
             ) as result`,
          [
            fixture.guardId,
            fixture.societyId,
            fixture.guardRosterId,
            briefingAt,
          ],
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
