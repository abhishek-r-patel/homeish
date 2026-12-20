// Verify P82 shared capacity, whole/partition relationships, buffers and closures.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

describe.skipIf(!hasDatabase)(
  'database amenity shared reservations (P82)',
  () => {
    let database: TestDatabase;
    let societyId: string;
    let admin: string;
    let resident: string;
    let housekeeping: string;
    let membershipId: string;
    let unitId: string;
    let wholeId: string;
    let sectionAId: string;
    let sectionBId: string;
    let slotId: string;
    let housekeepingMembershipId: string;

    beforeAll(async () => {
      database = await createTestDatabase();
      await database.asSuperuser(async (client) => {
        admin = await newAuthUser(client, 'p82-capacity-admin@example.test');
        resident = await newAuthUser(
          client,
          'p82-capacity-resident@example.test',
        );
        housekeeping = await newAuthUser(
          client,
          'p82-capacity-housekeeping@example.test',
        );
        await client.query(
          `insert into public.profiles(id,email,full_name) values
          ($1,'p82-capacity-admin@example.test','P82 Admin'),
          ($2,'p82-capacity-resident@example.test','P82 Resident'),
          ($3,'p82-capacity-housekeeping@example.test','P82 Housekeeping')`,
          [admin, resident, housekeeping],
        );
        societyId = (
          await client.query<{ id: string }>(
            `insert into public.societies(name,created_by)
           values ('P82 Society',$1) returning id`,
            [admin],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.module_configs(society_id,module_key,enabled,settings)
         values
          ($1,'core',true,'{}'),
          ($1,'amenity',true,'{}')`,
          [societyId],
        );
        membershipId = (
          await client.query<{ id: string }>(
            `insert into public.memberships(
             society_id,user_id,roles,status
           ) values
             ($1,$2,ARRAY['admin'],'active'),
             ($1,$3,ARRAY['resident'],'active'),
             ($1,$4,ARRAY['hk_supervisor'],'active')
           returning id`,
            [societyId, admin, resident, housekeeping],
          )
        ).rows.find((row) => row.id)!.id;
        const residentMembership = (
          await client.query<{ id: string }>(
            `select id from public.memberships
           where society_id=$1 and user_id=$2`,
            [societyId, resident],
          )
        ).rows[0]!.id;
        membershipId = residentMembership;
        housekeepingMembershipId = (
          await client.query<{ id: string }>(
            `select id from public.memberships
           where society_id=$1 and user_id=$2`,
            [societyId, housekeeping],
          )
        ).rows[0]!.id;
        unitId = (
          await client.query<{ id: string }>(
            `insert into public.units(society_id,number,created_by)
           values($1,'A-101',$2) returning id`,
            [societyId, admin],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.unit_occupants(
           society_id,unit_id,membership_id,relationship,is_primary,
           is_approver,status,created_by
         ) values($1,$2,$3,'owner',true,true,'active',$4)`,
          [societyId, unitId, membershipId, admin],
        );
        const amenities = await client.query<{
          id: string;
          name: string;
          updated_at: string;
        }>(
          `insert into public.amenities(
           society_id,name,capacity,fee_paise,rules,active,created_by,updated_by,client_request_id
         ) values
           ($1,'Whole Hall',10,0,'Keep clean',true,$2,$2,$3),
           ($1,'Hall A',5,0,'Keep clean',true,$2,$2,$4),
           ($1,'Hall B',5,0,'Keep clean',true,$2,$2,$5)
         returning id,name,updated_at`,
          [societyId, admin, randomUUID(), randomUUID(), randomUUID()],
        );
        wholeId = amenities.rows.find((row) => row.name === 'Whole Hall')!.id;
        sectionAId = amenities.rows.find((row) => row.name === 'Hall A')!.id;
        sectionBId = amenities.rows.find((row) => row.name === 'Hall B')!.id;
        slotId = (
          await client.query<{ id: string }>(
            `insert into public.amenity_slots(
             society_id,amenity_id,weekday,starts_local,ends_local
           ) values($1,$2,1,'09:00','11:00') returning id`,
            [societyId, sectionAId],
          )
        ).rows[0]!.id;
      });
    });

    afterAll(async () => {
      await database?.drop();
    });

    const asAdmin = <T>(query: (client: Client) => Promise<T>) =>
      database.asRole('authenticated', { sub: admin }, query, { commit: true });
    const asResident = <T>(query: (client: Client) => Promise<T>) =>
      database.asRole('authenticated', { sub: resident }, query, {
        commit: true,
      });
    const asHousekeeping = <T>(query: (client: Client) => Promise<T>) =>
      database.asRole('authenticated', { sub: housekeeping }, query, {
        commit: true,
      });

    const saveCapacity = (
      amenityId: string,
      parent: string | null,
      expected: string,
      values: Partial<{
        mode: string;
        setup: number;
        cleanup: number;
        lead: number;
      }> = {},
    ) =>
      asAdmin(async (client) =>
        client.query(
          `select public.amenity_capacity_save(
          $1,$2,$3,$4,$5,$6,$7,null,null,null,null,$8::text[],$9,$10
        ) as id`,
          [
            societyId,
            amenityId,
            parent,
            values.mode ?? 'exclusive',
            values.setup ?? 0,
            values.cleanup ?? 0,
            values.lead ?? 1440,
            ['wheelchair_access'],
            expected,
            randomUUID(),
          ],
        ),
      );

    it('keeps reservation data behind authenticated operations', async () => {
      for (const table of [
        'amenity_closures',
        'amenity_reservations',
        'amenity_reservation_spaces',
      ]) {
        expect(
          (
            await dbError(
              asAdmin((client) =>
                client.query(`select * from public.${table}`),
              ),
            )
          ).code,
        ).toBe('42501');
      }
    });

    it('saves whole/partition, shared and buffer rules without stale edits', async () => {
      const wholeVersion = await database.asSuperuser((client) =>
        client
          .query<{ updated_at: string }>(
            'select updated_at::text as updated_at from public.amenities where id=$1',
            [wholeId],
          )
          .then((result) => result.rows[0]!.updated_at),
      );
      const versionMatches = await database.asSuperuser((client) =>
        client
          .query<{ matches: boolean }>(
            'select updated_at = $2::timestamptz as matches from public.amenities where id=$1',
            [wholeId, wholeVersion],
          )
          .then((result) => result.rows[0]!.matches),
      );
      expect(versionMatches).toBe(true);
      await saveCapacity(wholeId, null, wholeVersion, {
        mode: 'shared',
        setup: 30,
        cleanup: 15,
      });
      expect(
        (await dbError(saveCapacity(wholeId, null, wholeVersion))).code,
      ).toBe('40001');
      const settings = await asAdmin(async (client) =>
        client
          .query<{
            result: { amenities: { name: string; booking_mode: string }[] };
          }>('select public.amenity_capacity_settings_get($1) as result', [
            societyId,
          ])
          .then((result) => result.rows[0]!.result),
      );
      expect(
        settings.amenities.find((amenity) => amenity.name === 'Whole Hall'),
      ).toMatchObject({ booking_mode: 'shared' });

      for (const child of [sectionAId, sectionBId]) {
        const updated = await database.asSuperuser((client) =>
          client
            .query<{ updated_at: string }>(
              'select updated_at::text as updated_at from public.amenities where id=$1',
              [child],
            )
            .then((result) => result.rows[0]!.updated_at),
        );
        await saveCapacity(child, wholeId, updated);
      }
    });

    it('counts shared capacity across whole and partition boundaries', async () => {
      const start = '2030-01-01T10:00:00+05:30';
      const end = '2030-01-01T11:00:00+05:30';
      const bookingId = randomUUID();
      await database.asSuperuser(async (client) => {
        await client.query(
          `insert into public.amenity_bookings(
           id,society_id,amenity_id,slot_id,unit_id,booked_by,
           starts_at,ends_at,amenity_name,capacity,guest_count,
           fee_paise,rules_snapshot,rules_accepted,status,client_request_id
         ) values(
           $1,$2,$3,$4,$5,$6,$7,$8,'Hall A',5,3,
           0,'',true,'confirmed',$9
         )`,
          [
            bookingId,
            societyId,
            sectionAId,
            slotId,
            unitId,
            resident,
            start,
            end,
            randomUUID(),
          ],
        );
        const reservationId = (
          await client.query<{ id: string }>(
            `insert into public.amenity_reservations(
             society_id,amenity_id,booking_id,unit_id,booked_by,slot_id,
             actual_starts_at,actual_ends_at,setup_minutes,cleanup_minutes,
             reserved_starts_at,reserved_ends_at,guest_count,booking_mode,
             capacity,status,source_kind,client_request_id
           ) values(
             $1,$2,$3,$4,$5,$6,$7,$8,0,0,$7,$8,3,'exclusive',
             5,'confirmed','migration',$9
           ) returning id`,
            [
              societyId,
              sectionAId,
              bookingId,
              unitId,
              resident,
              slotId,
              start,
              end,
              randomUUID(),
            ],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.amenity_reservation_spaces(
           reservation_id,society_id,space_amenity_id,capacity,booking_mode
         ) values($1,$2,$3,5,'exclusive'),($1,$2,$4,10,'shared')`,
          [reservationId, societyId, sectionAId, wholeId],
        );
      });
      const preview = (amenityId: string, guestCount: number) =>
        asAdmin(async (client) =>
          client
            .query<{ result: { available: boolean; conflict: unknown } }>(
              `select public.amenity_capacity_preview(
              $1,$2,$3::timestamptz,$4::timestamptz,$5
            ) as result`,
              [societyId, amenityId, start, end, guestCount],
            )
            .then((result) => result.rows[0]!.result),
        );
      expect((await preview(sectionAId, 1)).available).toBe(false);
      expect((await preview(sectionBId, 3)).available).toBe(true);
      expect((await preview(wholeId, 8)).available).toBe(false);
    });

    it('blocks related spaces during an active closure', async () => {
      await database.asSuperuser(async (client) =>
        client.query(
          `insert into public.amenity_closures(
           society_id,amenity_id,starts_at,ends_at,closure_kind,
           reason,client_request_id,created_by
         ) values(
           $1,$2,'2030-02-01T09:00:00+05:30',
           '2030-02-01T13:00:00+05:30','planned',
           'Planned maintenance inspection',$3,$4
         )`,
          [societyId, wholeId, randomUUID(), admin],
        ),
      );
      const preview = await asAdmin(async (client) =>
        client
          .query<{
            result: { available: boolean; conflict: { reason: string } };
          }>(
            `select public.amenity_capacity_preview(
            $1,$2,'2030-02-01T10:00:00+05:30',
            '2030-02-01T11:00:00+05:30',2
          ) as result`,
            [societyId, sectionBId],
          )
          .then((result) => result.rows[0]!.result),
      );
      expect(preview.available).toBe(false);
      expect(preview.conflict.reason).toBe('closed');
    });

    it('previews society-local closure impact before planned and emergency saves', async () => {
      const impact = await asAdmin(async (client) =>
        client
          .query<{
            result: {
              affected: { reservation_id: string; unit_id: string }[];
            };
          }>(
            `select public.amenity_closure_preview(
               $1,$2,'2030-01-01T10:00','2030-01-01T11:00'
             ) as result`,
            [societyId, sectionAId],
          )
          .then((result) => result.rows[0]!.result),
      );
      expect(impact.affected).toHaveLength(1);
      expect(impact.affected[0]!.unit_id).toBe(unitId);

      const savePlanned = asAdmin((client) =>
        client.query(
          `select public.amenity_closure_save(
             $1,$2,'2030-01-01T10:00','2030-01-01T11:00',
             'planned','Maintenance with booked use',false,$3,'p82-closure'
           )`,
          [societyId, sectionAId, randomUUID()],
        ),
      );
      expect((await dbError(savePlanned)).code).toBe('23514');
      const bypassedPlanned = asAdmin((client) =>
        client.query(
          `select public.amenity_closure_save(
             $1,$2,'2030-01-01T10:00','2030-01-01T11:00',
             'planned','Maintenance with booked use',true,$3,'p82-closure-bypass'
           )`,
          [societyId, sectionAId, randomUUID()],
        ),
      );
      expect((await dbError(bypassedPlanned)).code).toBe('23514');

      const emergencyId = await asAdmin(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_closure_save(
               $1,$2,'2030-01-01T10:00','2030-01-01T11:00',
               'emergency','Emergency repair requires closure',false,$3,
               'p82-closure-emergency'
             ) as id`,
            [societyId, sectionAId, randomUUID()],
          )
          .then((result) => result.rows[0]!.id),
      );
      expect(emergencyId).toEqual(expect.any(String));
    });

    it('commits and changes repeated dates atomically', async () => {
      const version = await database.asSuperuser((client) =>
        client
          .query<{ updated_at: string }>(
            'select updated_at::text as updated_at from public.amenities where id=$1',
            [sectionAId],
          )
          .then((result) => result.rows[0]!.updated_at),
      );
      const seriesId = await asResident(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_series_save(
              $1,$2,$3,$4,'weekly',2,true,
              '[
                "2030-01-07","2030-01-14","2030-01-21","2030-01-28",
                "2030-02-04","2030-02-11","2030-02-18","2030-02-25"
              ]'::jsonb,$5,$6,$7
            ) as id`,
            [
              societyId,
              sectionAId,
              slotId,
              unitId,
              version,
              randomUUID(),
              randomUUID(),
            ],
          )
          .then((result) => result.rows[0]!.id),
      );
      const series = await asResident(async (client) =>
        client
          .query<{
            result: {
              id: string;
              dates: {
                id: string;
                booking_id: string;
                version: number;
                state: string;
              }[];
            }[];
          }>('select public.amenity_series_get($1) as result', [societyId])
          .then((result) =>
            result.rows[0]!.result.find((entry) => entry.id === seriesId)!,
          ),
      );
      expect(series.dates).toHaveLength(8);
      const first = series.dates[0]!;
      const watchId = await asResident(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_watch_save(
              $1,$2,$3,'2030-01-07',$4,false,null,$5
            ) as id`,
            [societyId, sectionAId, slotId, unitId, randomUUID()],
          )
          .then((result) => result.rows[0]!.id),
      );
      await asResident((client) =>
        client.query(
          `select public.amenity_series_date_change(
            $1,$2,'skip',null,'Skip this repeat',$3,$4
          )`,
          [societyId, first.id, first.version, randomUUID()],
        ),
      );
      const changed = await asResident(async (client) =>
        client
          .query<{
            result: {
              id: string;
              dates: { id: string; state: string }[];
            }[];
          }>('select public.amenity_series_get($1) as result', [societyId])
          .then((result) =>
            result.rows[0]!.result.find((entry) => entry.id === seriesId)!,
          ),
      );
      expect(changed.dates.find((date) => date.id === first.id)?.state).toBe(
        'skipped',
      );
      const watch = await database.asSuperuser((client) =>
        client
          .query<{ active: boolean; notified_at: Date | null }>(
            'select active, notified_at from public.amenity_watches where id=$1',
            [watchId],
          )
          .then((result) => result.rows[0]!),
      );
      expect(watch.active).toBe(false);
      expect(watch.notified_at).toBeTruthy();

      const second = series.dates[1]!;
      await database.asSuperuser((client) =>
        client.query(
          `insert into public.amenity_booking_deposits(
             booking_id,society_id,original_amount_paise,current_amount_paise,
             required_before_confirmation,created_by,updated_by
           ) values($1,$2,200000,200000,true,$3,$3)`,
          [second.booking_id, societyId, admin],
        ),
      );
      expect(
        (
          await dbError(
            asResident((client) =>
              client.query(
                `select public.amenity_series_date_change(
                  $1,$2,'move','2030-02-04',
                  'The selected date clashes with another repeat',
                  $3,$4
                )`,
                [societyId, second.id, second.version, randomUUID()],
              ),
            ),
          )
        ).code,
      ).toBe('23P01');
      await asResident((client) =>
        client.query(
          `select public.amenity_series_date_change(
            $1,$2,'move','2030-03-04','Preserve the held deposit',$3,$4
          )`,
          [societyId, second.id, second.version, randomUUID()],
        ),
      );
      expect(
        await database.asSuperuser((client) =>
          client
            .query<{ count: string }>(
              'select count(*)::text as count from public.amenity_booking_deposits where booking_id=$1',
              [second.booking_id],
            )
            .then((result) => result.rows[0]!.count),
        ),
      ).toBe('1');
      const third = series.dates[2]!;
      await asResident((client) =>
        client.query(
          `select public.amenity_series_date_change(
            $1,$2,'cancel',null,'Household cannot attend this repeat',$3,$4
          )`,
          [societyId, third.id, third.version, randomUUID()],
        ),
      );

      const requestId = await asResident(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_request_create(
              $1,$2,$3,'2030-03-11',$4,2,true,$5,$6
            ) as id`,
            [societyId, sectionAId, slotId, unitId, randomUUID(), randomUUID()],
          )
          .then((result) => result.rows[0]!.id),
      );
      await asAdmin((client) =>
        client.query(
          `select public.amenity_request_decide(
            $1,$2,'approved',null,1,$3,$4
          )`,
          [societyId, requestId, randomUUID(), randomUUID()],
        ),
      );
      const requestState = await asResident(async (client) =>
        client
          .query<{ result: { id: string; status: string }[] }>(
            'select public.amenity_requests_get($1) as result',
            [societyId],
          )
          .then((result) =>
            result.rows[0]!.result.find((entry) => entry.id === requestId),
          ),
      );
      expect(requestState?.status).toBe('approved');
      const rejectedId = await asResident(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_request_create(
              $1,$2,$3,'2030-02-04',$4,3,true,$5,$6
            ) as id`,
            [societyId, sectionAId, slotId, unitId, randomUUID(), randomUUID()],
          )
          .then((result) => result.rows[0]!.id),
      );
      await asAdmin((client) =>
        client.query(
          `select public.amenity_request_decide(
            $1,$2,'rejected','No matching review window',1,$3,$4
          )`,
          [societyId, rejectedId, randomUUID(), randomUUID()],
        ),
      );
      expect(
        await database.asSuperuser((client) =>
          client
            .query<{ count: string }>(
              `select count(*)::text as count
               from public.amenity_watches
               where source_request_id=$1 and guest_count=3 and active`,
              [rejectedId],
            )
            .then((result) => result.rows[0]!.count),
        ),
      ).toBe('1');
    });

    it('tracks equipment stock, issue, return and condition without over-allocation', async () => {
      const equipmentId = await asAdmin(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_equipment_save(
            $1,null,$2,'Stackable chairs',4,0,0,true,null,$3,$4
          ) as id`,
            [societyId, sectionAId, randomUUID(), randomUUID()],
          )
          .then((result) => result.rows[0]!.id),
      );
      const reservationId = await database.asSuperuser(async (client) =>
        client
          .query<{ id: string }>(
            `select reservation.id
           from public.amenity_reservations as reservation
           join public.amenity_bookings as booking
             on booking.society_id=reservation.society_id
            and booking.id=reservation.booking_id
           where reservation.society_id=$1
             and reservation.status='confirmed'
             and booking.unit_id=$2
           order by reservation.created_at desc
           limit 1`,
            [societyId, unitId],
          )
          .then((result) => result.rows[0]!.id),
      );
      expect(
        (
          await dbError(
            asHousekeeping((client) =>
              client.query(
                `select public.amenity_check_record(
                  $1,$2,'before',null,'Unassigned inspection',null,$3,$4
                )`,
                [societyId, reservationId, randomUUID(), randomUUID()],
              ),
            ),
          )
        ).code,
      ).toBe('42501');
      await asAdmin((client) =>
        client.query(
          `select public.amenity_inspection_assignment_save(
            $1,$2,$3,$4
          )`,
          [societyId, reservationId, housekeepingMembershipId, randomUUID()],
        ),
      );
      const equipmentReservationId = await asResident(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_equipment_reserve(
            $1,$2,$3,4,$4,$5
          ) as id`,
            [societyId, equipmentId, reservationId, randomUUID(), randomUUID()],
          )
          .then((result) => result.rows[0]!.id),
      );
      await asAdmin((client) =>
        client.query(
          `select public.amenity_equipment_transition(
          $1,$2,'issued',4,'Issued all chairs',null,1,$3
        )`,
          [societyId, equipmentReservationId, randomUUID()],
        ),
      );
      await asAdmin((client) =>
        client.query(
          `select public.amenity_equipment_transition(
          $1,$2,'returned',4,'Returned all chairs',null,2,$3
        )`,
          [societyId, equipmentReservationId, randomUUID()],
        ),
      );
      await asAdmin((client) =>
        client.query(
          `select public.amenity_check_record(
          $1,$2,'attendance',6,'All chairs and attendance were checked',null,$3,$4
        )`,
          [societyId, reservationId, randomUUID(), randomUUID()],
        ),
      );
      const closed = await database.asSuperuser((client) =>
        client
          .query<{ status: string; returned_quantity: number }>(
            `select status,returned_quantity
           from public.amenity_equipment_reservations
           where id=$1`,
            [equipmentReservationId],
          )
          .then((result) => result.rows[0]!),
      );
      expect(closed).toMatchObject({
        status: 'returned',
        returned_quantity: 4,
      });
      const attended = await database.asSuperuser((client) =>
        client
          .query<{ status: string }>(
            'select status from public.amenity_reservations where id=$1',
            [reservationId],
          )
          .then((result) => result.rows[0]!),
      );
      expect(attended.status).toBe('used');
      const summary = await asAdmin(async (client) =>
        client
          .query<{ result: { upcoming_reservations: number } }>(
            'select public.amenity_facility_summary_get($1) as result',
            [societyId],
          )
          .then((result) => result.rows[0]!.result),
      );
      expect(summary.upcoming_reservations).toBeGreaterThanOrEqual(1);

      const bookingId = await database.asSuperuser((client) =>
        client
          .query<{ booking_id: string }>(
            'select booking_id from public.amenity_reservations where id=$1',
            [reservationId],
          )
          .then((result) => result.rows[0]!.booking_id),
      );
      const damageId = await asAdmin(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_damage_open(
              $1,$2,300000,$3,'Two damaged chairs after the event',$4,$5
            ) as id`,
            [
              societyId,
              reservationId,
              `${societyId}/amenity-deposits/${bookingId}/damage.pdf`,
              randomUUID(),
              randomUUID(),
            ],
          )
          .then((result) => result.rows[0]!.id),
      );
      await asResident((client) =>
        client.query(
          `select public.amenity_damage_respond(
            $1,$2,'agree','Evidence is correct',1,$3
          )`,
          [societyId, damageId, randomUUID()],
        ),
      );
      await database.asSuperuser((client) =>
        client.query(
          `update public.module_configs
           set settings=settings || '{"damage_mode":"full_fine"}'::jsonb
           where society_id=$1 and module_key='amenity'`,
          [societyId],
        ),
      );
      const settlement = await asAdmin(async (client) =>
        client
          .query<{ result: { status: string; fine_paise: number } }>(
            `select public.amenity_damage_settle(
              $1,$2,2,$3,$4
            ) as result`,
            [societyId, damageId, randomUUID(), randomUUID()],
          )
          .then((result) => result.rows[0]!.result),
      );
      expect(settlement).toMatchObject({
        status: 'manual_required',
        fine_paise: 300000,
        settlement_mode: 'deposit_first',
      });

      const disputedId = await asAdmin(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_damage_open(
              $1,$2,50000,$3,'Disputed broken fitting',$4,$5
            ) as id`,
            [
              societyId,
              reservationId,
              `${societyId}/amenity-deposits/${bookingId}/disputed.pdf`,
              randomUUID(),
              randomUUID(),
            ],
          )
          .then((result) => result.rows[0]!.id),
      );
      await asResident((client) =>
        client.query(
          `select public.amenity_damage_respond(
            $1,$2,'dispute','Amount needs itemised review',1,$3
          )`,
          [societyId, disputedId, randomUUID()],
        ),
      );
      await asAdmin((client) =>
        client.query(
          `select public.amenity_damage_resolve(
            $1,$2,25000,'Reasoned admin review reduced the supported amount',
            2,$3,$4
          )`,
          [societyId, disputedId, randomUUID(), randomUUID()],
        ),
      );
      const resolved = await database.asSuperuser((client) =>
        client
          .query<{ status: string; amount_paise: string }>(
            'select status,amount_paise::text from public.amenity_damage_cases where id=$1',
            [disputedId],
          )
          .then((result) => result.rows[0]!),
      );
      expect(resolved).toEqual({ status: 'agreed', amount_paise: '25000' });
    });

    it('reserves standalone stock and scopes hired equipment to its assignment', async () => {
      const equipmentId = await asAdmin(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_equipment_save(
              $1,null,null,'Portable projector',2,0,0,true,null,$2,$3
            ) as id`,
            [societyId, randomUUID(), randomUUID()],
          )
          .then((result) => result.rows[0]!.id),
      );
      const hireId = await asResident(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_equipment_standalone_reserve(
              $1,$2,$3,'2030-03-01T09:00','2030-03-01T11:00',
              2,$4,$5
            ) as id`,
            [societyId, equipmentId, unitId, randomUUID(), randomUUID()],
          )
          .then((result) => result.rows[0]!.id),
      );
      expect(
        (
          await dbError(
            asResident((client) =>
              client.query(
                `select public.amenity_equipment_standalone_reserve(
                  $1,$2,$3,'2030-03-01T10:00','2030-03-01T12:00',
                  1,$4,$5
                )`,
                [societyId, equipmentId, unitId, randomUUID(), randomUUID()],
              ),
            ),
          )
        ).code,
      ).toBe('23P01');
      await asAdmin((client) =>
        client.query(
          `select public.amenity_equipment_hire_assignment_save(
            $1,$2,$3,$4
          )`,
          [societyId, hireId, housekeepingMembershipId, randomUUID()],
        ),
      );
      await asHousekeeping((client) =>
        client.query(
          `select public.amenity_equipment_hire_transition(
            $1,$2,'issued',null,2,$3
          )`,
          [societyId, hireId, randomUUID()],
        ),
      );
    });

    it('serializes equivalent equipment acceptance and keeps original prices', async () => {
      const transitionDefinitions = await database.asSuperuser((client) =>
        client
          .query<{ private_source: string; public_source: string }>(
            `select
               pg_get_functiondef(
                 'private.amenity_equipment_transition(
                   uuid,uuid,text,integer,text,text,integer,text
                 )'::regprocedure
               ) as private_source,
               pg_get_functiondef(
                 'public.amenity_equipment_transition(
                   uuid,uuid,text,integer,text,text,integer,text
                 )'::regprocedure
               ) as public_source`,
          )
          .then((result) => result.rows[0]!),
      );
      expect(transitionDefinitions.private_source).not.toContain(
        'private.create_notification',
      );
      expect(transitionDefinitions.public_source).toContain(
        'private.amenity_equipment_transition',
      );
      await database.asSuperuser(async (client) => {
        await client.query(
          `insert into public.module_configs(society_id,module_key,enabled,settings)
           values ($1,'billing',true,'{}'),($1,'expense',true,'{}')
           on conflict (society_id,module_key)
           do update set enabled=true`,
          [societyId],
        );
        await client.query(
          `update public.module_configs
           set settings=settings || '{"equipment_hire_enabled":true}'::jsonb
           where society_id=$1 and module_key='amenity'`,
          [societyId],
        );
      });
      const saveEquipment = (name: string, fee: number, deposit: number) =>
        asAdmin(async (client) =>
          client
            .query<{ id: string }>(
              `select public.amenity_equipment_save(
                $1,null,null,$2,1,$3,$4,true,null,$5,$6
              ) as id`,
              [societyId, name, fee, deposit, randomUUID(), randomUUID()],
            )
            .then((result) => result.rows[0]!.id),
        );
      const firstOriginalId = await saveEquipment(
        'Original projector A',
        100,
        200,
      );
      const secondOriginalId = await saveEquipment(
        'Original projector B',
        100,
        200,
      );
      const replacementId = await saveEquipment(
        'Equivalent projector',
        350,
        900,
      );
      const reserve = (equipmentId: string) =>
        asResident(async (client) =>
          client
            .query<{ id: string }>(
              `select public.amenity_equipment_standalone_reserve(
                $1,$2,$3,'2031-04-01T09:00','2031-04-01T11:00',
                1,$4,$5
              ) as id`,
              [societyId, equipmentId, unitId, randomUUID(), randomUUID()],
            )
            .then((result) => result.rows[0]!.id),
        );
      const firstHireId = await reserve(firstOriginalId);
      const secondHireId = await reserve(secondOriginalId);
      const linkedBookingDate = await database.asSuperuser((client) =>
        client
          .query<{ value: string }>(
            `select (
              current_date + CASE
                WHEN (8 - extract(dow from current_date)::integer) % 7 = 0
                  THEN 7
                ELSE (8 - extract(dow from current_date)::integer) % 7
              END
            )::date::text as value`,
          )
          .then((result) => result.rows[0]!.value),
      );
      const linkedBookingId = await database.asSuperuser(async (client) =>
        client
          .query<{ id: string }>(
            `insert into public.amenity_bookings (
              society_id,amenity_id,slot_id,unit_id,booked_by,
              starts_at,ends_at,amenity_name,capacity,guest_count,fee_paise,
              rules_snapshot,rules_accepted,status,client_request_id
            )
            select $1,$2,$3,$4,$5,
              ($6::date + '09:00'::time)
                at time zone (select timezone from public.societies where id=$1),
              ($6::date + '11:00'::time)
                at time zone (select timezone from public.societies where id=$1),
              'Hall A',5,1,0,'Keep clean',true,'confirmed',$7
            returning id`,
            [
              societyId,
              sectionAId,
              slotId,
              unitId,
              resident,
              linkedBookingDate,
              randomUUID(),
            ],
          )
          .then((result) => result.rows[0]!.id),
      );
      const linkedReservationId = await database.asSuperuser((client) =>
        client
          .query<{ id: string }>(
            `insert into public.amenity_reservations (
              society_id,amenity_id,booking_id,unit_id,booked_by,slot_id,
              actual_starts_at,actual_ends_at,setup_minutes,cleanup_minutes,
              reserved_starts_at,reserved_ends_at,guest_count,booking_mode,
              capacity,status,source_kind,client_request_id
            )
            select booking.society_id,booking.amenity_id,booking.id,
              booking.unit_id,booking.booked_by,$2,booking.starts_at,
              booking.ends_at,0,0,booking.starts_at,booking.ends_at,1,
              'shared',5,'confirmed','booking',$3
            from public.amenity_bookings as booking
            where booking.id=$1
            returning id`,
            [linkedBookingId, slotId, randomUUID()],
          )
          .then((result) => result.rows[0]!.id),
      );
      const linkedItemId = await asResident(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_equipment_reserve(
              $1,$2,$3,1,$4,$5
            ) as id`,
            [
              societyId,
              firstOriginalId,
              linkedReservationId,
              randomUUID(),
              randomUUID(),
            ],
          )
          .then((result) => result.rows[0]!.id),
      );
      await database.asSuperuser(async (client) => {
        await client.query('begin');
        await client.query(
          `update public.amenity_equipment
           set unavailable_quantity=1
           where society_id=$1 and id=$2`,
          [societyId, firstOriginalId],
        );
        await client.query(
          `update public.amenity_equipment
           set unavailable_quantity=0
           where society_id=$1 and id=$2`,
          [societyId, firstOriginalId],
        );
        await client.query('commit');
      });
      expect(
        await database.asSuperuser((client) =>
          client
            .query<{ count: string }>(
              `select count(*)::text as count
               from public.amenity_equipment_replacement_work
               where original_equipment_id=$1`,
              [firstOriginalId],
            )
            .then((result) => result.rows[0]!.count),
        ),
      ).toBe('0');
      await database.asSuperuser((client) =>
        client.query(
          `update public.amenity_equipment
           set unavailable_quantity=1
           where society_id=$1 and id in ($2,$3)`,
          [societyId, firstOriginalId, secondOriginalId],
        ),
      );
      await database.asSuperuser(async (client) => {
        await client.query(
          `update public.amenity_equipment
           set unavailable_quantity=0
           where society_id=$1 and id in ($2,$3)`,
          [societyId, firstOriginalId, secondOriginalId],
        );
        await client.query(
          `update public.amenity_equipment
           set unavailable_quantity=1
           where society_id=$1 and id in ($2,$3)`,
          [societyId, firstOriginalId, secondOriginalId],
        );
      });
      const allWork = await asAdmin(async (client) =>
        client
          .query<{
            result: { id: string; source_id: string; status: string }[];
          }>('select public.amenity_equipment_replacements_get($1) as result', [
            societyId,
          ])
          .then((result) => result.rows[0]!.result),
      );
      const affected = allWork.filter((work) =>
        [firstHireId, secondHireId].includes(work.source_id),
      );
      expect(affected).toHaveLength(2);
      expect(affected.every((work) => work.status === 'open')).toBe(true);
      expect(
        await asResident(async (client) =>
          client
            .query<{ result: unknown[] }>(
              'select public.amenity_equipment_replacements_get($1) as result',
              [societyId],
            )
            .then((result) => result.rows[0]!.result),
        ),
      ).toEqual([]);
      const linkedWork = allWork.find(
        (work) => work.source_id === linkedItemId,
      );
      expect(linkedWork?.status).toBe('open');
      expect(
        await database.asSuperuser((client) =>
          client
            .query<{ count: string }>(
              `select count(*)::text as count
               from public.notifications
               where entity_id=$1 and request_id='amenity-equipment-impact'`,
              [linkedWork!.id],
            )
            .then((result) => result.rows[0]!.count),
        ),
      ).toBe('1');

      for (const work of affected) {
        await asAdmin((client) =>
          client.query(
            `select public.amenity_equipment_replacement_offer(
              $1,$2,$3,1,$4,$5
            )`,
            [societyId, work.id, replacementId, randomUUID(), randomUUID()],
          ),
        );
      }
      const decisionIds = [randomUUID(), randomUUID()];
      const attempts = await Promise.allSettled(
        affected.map((work, index) =>
          asResident(async (client) =>
            client
              .query<{
                result: {
                  id: string;
                  decision: string;
                  status: string;
                  version: number;
                };
              }>(
                `select public.amenity_equipment_replacement_decide(
                  $1,$2,'accept',2,$3,$4
                ) as result`,
                [societyId, work.id, decisionIds[index], randomUUID()],
              )
              .then((result) => result.rows[0]!.result),
          ),
        ),
      );
      const accepted = attempts.filter(
        (attempt) => attempt.status === 'fulfilled',
      );
      const rejected = attempts.filter(
        (attempt) => attempt.status === 'rejected',
      );
      expect(accepted).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0] as PromiseRejectedResult).reason.code).toBe('23P01');
      const winner = attempts.findIndex(
        (attempt) => attempt.status === 'fulfilled',
      );
      expect(
        await asResident(async (client) =>
          client
            .query<{ result: { id: string; status: string } }>(
              `select public.amenity_equipment_replacement_decide(
                $1,$2,'accept',2,$3,$4
              ) as result`,
              [
                societyId,
                affected[winner]!.id,
                decisionIds[winner],
                randomUUID(),
              ],
            )
            .then((result) => result.rows[0]!.result),
        ),
      ).toMatchObject({ id: affected[winner]!.id, status: 'accepted' });
      expect(
        (
          await dbError(
            asResident((client) =>
              client.query(
                `select public.amenity_equipment_replacement_decide(
                  $1,$2,'replan',2,$3,$4
                )`,
                [
                  societyId,
                  affected[winner]!.id,
                  decisionIds[winner],
                  randomUUID(),
                ],
              ),
            ),
          )
        ).code,
      ).toBe('23505');

      const replacementDamageHireId = await asResident(async (client) =>
        client
          .query<{ id: string }>(
            `select public.amenity_equipment_standalone_reserve(
              $1,$2,$3,'2031-03-01T09:00','2031-03-01T11:00',
              1,$4,$5
            ) as id`,
            [societyId, replacementId, unitId, randomUUID(), randomUUID()],
          )
          .then((result) => result.rows[0]!.id),
      );
      await asAdmin((client) =>
        client.query(
          `select public.amenity_equipment_hire_deposit_event_record(
            $1,$2,'receipt',900,'2030-12-01',
            $3,'Replacement stock deposit evidence',$4
          )`,
          [
            societyId,
            replacementDamageHireId,
            `${societyId}/amenity-equipment/replacement-receipt.pdf`,
            randomUUID(),
          ],
        ),
      );
      await asAdmin((client) =>
        client.query(
          `select public.amenity_equipment_hire_transition(
            $1,$2,'damaged',$3,1,$4
          )`,
          [
            societyId,
            replacementDamageHireId,
            `${societyId}/amenity-equipment/damage.pdf`,
            randomUUID(),
          ],
        ),
      );
      expect(
        await database.asSuperuser((client) =>
          client
            .query<{ count: string }>(
              `select count(*)::text as count
               from public.amenity_equipment_replacement_work
               where equipment_hire_id=$1`,
              [affected[winner]!.source_id],
            )
            .then((result) => result.rows[0]!.count),
        ),
      ).toBe('2');

      const loser = winner === 0 ? 1 : 0;
      await asAdmin((client) =>
        client.query(
          `select public.amenity_equipment_hire_transition(
            $1,$2,'cancelled',null,1,$3
          )`,
          [societyId, affected[loser]!.source_id, randomUUID()],
        ),
      );
      expect(
        await database.asSuperuser((client) =>
          client
            .query<{ status: string }>(
              `select status
               from public.amenity_equipment_replacement_work
               where id=$1`,
              [affected[loser]!.id],
            )
            .then((result) => result.rows[0]!.status),
        ),
      ).toBe('source_closed');
      await asAdmin((client) =>
        client.query(
          `select public.amenity_equipment_replacement_offer(
            $1,$2,$3,1,$4,$5
          )`,
          [
            societyId,
            linkedWork!.id,
            replacementId,
            randomUUID(),
            randomUUID(),
          ],
        ),
      );
      await asResident((client) =>
        client.query(
          `select public.amenity_equipment_replacement_decide(
            $1,$2,'cancel',2,$3,$4
          )`,
          [societyId, linkedWork!.id, randomUUID(), randomUUID()],
        ),
      );
      const linkedItem = await database.asSuperuser((client) =>
        client
          .query<{
            status: string;
            credit_ledger_id: string | null;
            credit_amount_paise: string | null;
          }>(
            `select item.status,item.credit_ledger_id::text as credit_ledger_id,
                    credit.amount_paise::text as credit_amount_paise
             from public.amenity_equipment_reservations as item
             left join public.billing_ledger_entries as credit
               on credit.id=item.credit_ledger_id
             where item.id=$1`,
            [linkedItemId],
          )
          .then((result) => result.rows[0]!),
      );
      expect(linkedItem.status).toBe('cancelled');
      expect(linkedItem.credit_ledger_id).toEqual(expect.any(String));
      expect(linkedItem.credit_amount_paise).toBe('100');
      const hires = await database.asSuperuser((client) =>
        client
          .query<{
            id: string;
            equipment_id: string;
            fee_total_paise: string;
            deposit_total_paise: string;
            status: string;
          }>(
            `select id,equipment_id,fee_total_paise::text,
                    deposit_total_paise::text,status
             from public.amenity_equipment_hires
             where id=any($1::uuid[])
             order by id`,
            [[firstHireId, secondHireId]],
          )
          .then((result) => result.rows),
      );
      expect(
        hires.filter((hire) => hire.equipment_id === replacementId),
      ).toHaveLength(1);
      for (const hire of hires) {
        expect(hire.fee_total_paise).toBe('100');
        expect(hire.deposit_total_paise).toBe('200');
      }
      expect(hires.filter((hire) => hire.status === 'cancelled')).toHaveLength(
        1,
      );
      const nextIncident = await database.asSuperuser((client) =>
        client
          .query<{ id: string; version: number }>(
            `select id,version
             from public.amenity_equipment_replacement_work
             where equipment_hire_id=$1 and status='open'
             order by created_at desc
             limit 1`,
            [affected[winner]!.source_id],
          )
          .then((result) => result.rows[0]!),
      );
      await asAdmin((client) =>
        client.query(
          `select public.amenity_equipment_replacement_offer(
            $1,$2,$3,$4,$5,$6
          )`,
          [
            societyId,
            nextIncident.id,
            firstOriginalId,
            nextIncident.version,
            randomUUID(),
            randomUUID(),
          ],
        ),
      );
      expect(
        await asResident(async (client) =>
          client
            .query<{ result: { id: string }[] }>(
              'select public.amenity_equipment_replacements_get($1) as result',
              [societyId],
            )
            .then((result) => result.rows[0]!.result),
        ),
      ).toHaveLength(1);
      await database.asSuperuser((client) =>
        client.query(
          `update public.unit_occupants
           set status='ended'
           where society_id=$1 and unit_id=$2 and membership_id=$3`,
          [societyId, unitId, membershipId],
        ),
      );
      expect(
        await asResident(async (client) =>
          client
            .query<{ result: { id: string }[] }>(
              'select public.amenity_equipment_replacements_get($1) as result',
              [societyId],
            )
            .then((result) => result.rows[0]!.result),
        ),
      ).toEqual([]);
    });
  },
);
