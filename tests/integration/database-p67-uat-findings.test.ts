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
        }>(`
          select
            (
              select count(*)::integer
              from public.staff_members as staff
              join public.staff_unit_links as link
                on link.society_id = staff.society_id
               and link.staff_id = staff.id
              join public.societies as society on society.id = staff.society_id
              where society.is_demo
                and society.slug = 'green-meadows'
                and staff.full_name = 'Demo Gate Helper'
                and staff.staff_type = 'domestic'
                and staff.status = 'active'
                and link.status = 'active'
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
            ) as "alignedClubhouseSlots"
        `),
      );
      expect(operationalUatSeed.rows[0]).toEqual({
        activeGateStaff: 1,
        alignedClubhouseSlots: 1,
      });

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
    } finally {
      await database.drop();
    }
  });
});
