// Verify P67 demo repairs expose deterministic gate staff and amenity evidence.
import { describe, expect, it } from 'vitest';
import { createTestDatabase, hasDatabase } from './support/database';

describe.skipIf(!hasDatabase)('database P67 UAT findings', () => {
  it('repairs operational demo records once and keeps the result stable', async () => {
    const database = await createTestDatabase();
    try {
      await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query('select public.demo_seed_apply($1, $2) as result', [
            '2026-12-03',
            'p67-uat-seed-test',
          ]),
        { commit: true },
      );

      const operationalUatSeed = await database.asSuperuser((client) =>
        client.query<{
          activeGateStaff: number;
          alignedClubhouseSlots: number;
          wrongGateStaffLinks: number;
        }>(`
          select
            (
              select count(*)::integer
              from public.staff_members as staff
              join public.staff_unit_links as link
                on link.society_id = staff.society_id
               and link.staff_id = staff.id
              join public.units as unit
                on unit.society_id = link.society_id
               and unit.id = link.unit_id
              join public.societies as society on society.id = staff.society_id
              where society.is_demo
                and society.slug = 'green-meadows'
                and staff.full_name = 'Demo Gate Helper'
                and staff.staff_type = 'domestic'
                and staff.status = 'active'
                and link.status = 'active'
                and unit.number = 'A-01B'
            ) as "activeGateStaff",
            (
              select count(*)::integer
              from public.amenity_slots as slot
              join public.amenity_bookings as booking
                on booking.society_id = slot.society_id
               and booking.slot_id = slot.id
              join public.amenities as amenity
                on amenity.society_id = slot.society_id
               and amenity.id = slot.amenity_id
              join public.societies as society on society.id = slot.society_id
              where society.is_demo
                and society.slug = 'green-meadows'
                and amenity.name = 'Demo Clubhouse'
                and booking.status = 'confirmed'
                and slot.weekday = extract(
                  dow from (booking.starts_at at time zone 'Asia/Kolkata')
                )
            ) as "alignedClubhouseSlots",
            (
              select count(*)::integer
              from public.staff_members as staff
              join public.staff_unit_links as link
                on link.society_id = staff.society_id
               and link.staff_id = staff.id
              join public.units as unit
                on unit.society_id = link.society_id
               and unit.id = link.unit_id
              where staff.staff_code = 'B1C2D3E4F5'
                and link.status = 'active'
                and unit.number <> 'A-01B'
            ) as "wrongGateStaffLinks"
        `),
      );
      expect(operationalUatSeed.rows[0]).toEqual({
        activeGateStaff: 1,
        alignedClubhouseSlots: 1,
        wrongGateStaffLinks: 0,
      });
      const firstLink = await database.asSuperuser((client) =>
        client.query<{ id: string; decidedAt: string }>(`
          select link.id, link.decided_at as "decidedAt"
          from public.staff_unit_links as link
          join public.staff_members as staff
            on staff.society_id = link.society_id
           and staff.id = link.staff_id
          join public.units as unit
            on unit.society_id = link.society_id
           and unit.id = link.unit_id
          where staff.staff_code = 'B1C2D3E4F5'
            and link.status = 'active'
            and unit.number = 'A-01B'
        `),
      );
      expect(firstLink.rows).toHaveLength(1);

      await database.asSuperuser((client) =>
        client.query(`
          select private.demo_repair_operations_records(
            pg_catalog.jsonb_build_object(
              'societyId', society.id,
              'slug', society.slug
            )
          )
          from public.societies as society
          where society.slug = 'green-meadows' and society.is_demo
        `),
      );
      const afterRepair = await database.asSuperuser((client) =>
        client.query<{ count: number }>(
          `select count(*)::integer as count
           from public.staff_members
           where full_name = 'Demo Gate Helper'`,
        ),
      );
      expect(afterRepair.rows[0]!.count).toBe(1);
      const stableLink = await database.asSuperuser((client) =>
        client.query<{
          activeLinks: number;
          decidedAt: string;
          wrongLinks: number;
        }>(`
          select
            count(*) filter (
              where unit.number = 'A-01B' and link.status = 'active'
            )::integer as "activeLinks",
            max(link.decided_at::text) filter (
              where unit.number = 'A-01B' and link.status = 'active'
            ) as "decidedAt",
            count(*) filter (
              where unit.number <> 'A-01B' and link.status = 'active'
            )::integer as "wrongLinks"
          from public.staff_unit_links as link
          join public.staff_members as staff
            on staff.society_id = link.society_id
           and staff.id = link.staff_id
          join public.units as unit
            on unit.society_id = link.society_id
           and unit.id = link.unit_id
          where staff.staff_code = 'B1C2D3E4F5'
        `),
      );
      expect(stableLink.rows[0]).toMatchObject({
        activeLinks: 1,
        wrongLinks: 0,
      });
      expect(new Date(stableLink.rows[0]!.decidedAt).toISOString()).toBe(
        new Date(firstLink.rows[0]!.decidedAt).toISOString(),
      );
    } finally {
      await database.drop();
    }
  });
});
