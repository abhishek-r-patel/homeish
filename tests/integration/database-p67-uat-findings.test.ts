// Verify P67 demo repairs expose deterministic gate staff and amenity evidence.
import { describe, expect, it } from 'vitest';
import { amenityWorkspaceSchema } from '../../src/modules/amenity/schemas/validation';
import { meetingMemberListSchema } from '../../src/modules/meeting/schemas/validation';
import {
  pollAdminGetSchema,
  pollParticipationSchema,
  pollResultsSchema,
} from '../../src/modules/poll/schemas/validation';
import { vendorDetailSchema } from '../../src/modules/vendor/schemas/vendor-read-models';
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

      await database.asSuperuser((client) =>
        client.query(`
          do $$
          declare
            demo_society jsonb;
          begin
            select pg_catalog.jsonb_build_object(
              'societyId', society.id,
              'slug', society.slug
            )
            into demo_society
            from public.societies as society
            where society.is_demo and society.slug = 'green-meadows';

            perform pg_catalog.set_config('poll.lifecycle_write', 'on', true);
            perform pg_catalog.set_config('poll.deadline_extension', 'on', true);
            update public.poll_votes as vote
            set closes_at = current_date,
                completed_at = current_date,
                status = 'completed',
                completion_mode = 'deadline',
                completion_reason = null,
                final_eligible_count = 1,
                final_submitted_count = 0
            where vote.society_id = (demo_society ->> 'societyId')::uuid
              and vote.title = 'Demo poll active';
            perform pg_catalog.set_config('poll.lifecycle_write', 'off', true);
            perform pg_catalog.set_config('poll.deadline_extension', 'off', true);

            perform private.demo_repair_complete_uat_records(
              demo_society,
              current_date
            );
          end;
          $$;
        `),
      );

      const completeUatSeed = await database.asSuperuser((client) =>
        client.query<{
          vendorPathValid: boolean;
          postedEntryCount: number;
          activePollChoices: number;
          activePollEligible: number;
          completedOptionTotal: number;
          residentMeetingInvites: number;
          completedProofs: number;
          completedConsents: number;
          sosTransitionEvents: number;
          heldMeetingIsPast: boolean;
        }>(`
          select
            exists (
              select 1
              from public.vendor_documents as document
              join public.societies as society
                on society.id = document.society_id
              where society.is_demo
                and society.slug = 'green-meadows'
                and document.title = 'Demo contractor certificate'
                and document.path ~
                  '^[0-9a-f-]{36}/vendors/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'
            ) as "vendorPathValid",
            (
              select count(*)::integer
              from public.expense_book_entries as entry
              join public.expenses as expense
                on expense.society_id = entry.society_id
               and expense.id = entry.expense_id
              where expense.payee = 'Demo Plumbing Supplier'
            ) as "postedEntryCount",
            (
              select count(*)::integer
              from public.poll_options as option
              join public.poll_votes as vote
                on vote.society_id = option.society_id
               and vote.id = option.vote_id
              where vote.title = 'Demo poll active'
            ) as "activePollChoices",
            (
              select count(*)::integer
              from public.poll_electorate as electorate
              join public.poll_votes as vote
                on vote.society_id = electorate.society_id
               and vote.id = electorate.vote_id
              where vote.title = 'Demo poll active'
            ) as "activePollEligible",
            (
              select coalesce(sum(option.final_count), 0)::integer
              from public.poll_options as option
              join public.poll_votes as vote
                on vote.society_id = option.society_id
               and vote.id = option.vote_id
              where vote.title = 'Demo poll completed'
            ) as "completedOptionTotal",
            (
              select count(*)::integer
              from public.meeting_invited_units as invited
              join public.meetings as meeting
                on meeting.society_id = invited.society_id
               and meeting.id = invited.meeting_id
              where meeting.status <> 'draft'
                and invited.unit_label = 'Demo Block A-A-01A'
            ) as "residentMeetingInvites",
            (
              select count(*)::integer
              from public.tenancy_documents as document
              join public.tenancy_moves as move
                on move.society_id = document.society_id
               and move.id = document.move_id
              where move.status = 'completed'
                and document.kind = 'rental_agreement'
            ) as "completedProofs",
            (
              select count(*)::integer
              from public.tenancy_moves as move
              where move.status = 'completed'
                and move.owner_consent_occupancy_id is not null
                and move.consented_at is not null
                and move.consented_by is not null
            ) as "completedConsents",
            (
              select count(*)::integer
              from public.sos_alert_events as event
              join public.sos_alerts as alert
                on alert.society_id = event.society_id
               and alert.id = event.alert_id
              where alert.note like 'Synthetic%'
            ) as "sosTransitionEvents",
            exists (
              select 1
              from public.meetings as meeting
              join public.societies as society
                on society.id = meeting.society_id
              where society.is_demo
                and society.slug = 'green-meadows'
                and meeting.title = 'Demo meeting held'
                and meeting.status = 'held'
                and meeting.starts_at::date < current_date
                and meeting.held_at < clock_timestamp()
            ) as "heldMeetingIsPast"
        `),
      );
      const reportActor = await database.asSuperuser((client) =>
        client.query<{ societyId: string; adminId: string }>(`
          select society.id as "societyId", profile.id as "adminId"
          from public.societies as society
          join public.memberships as membership
            on membership.society_id = society.id
          join public.profiles as profile
            on profile.id = membership.user_id
          where society.is_demo
            and society.slug = 'green-meadows'
            and membership.roles @> ARRAY['admin']::text[]
            and profile.email =
              'admin.green-meadows@demo.homeish.invalid'::extensions.citext
          limit 1
        `),
      );
      const report = await database.asRole(
        'authenticated',
        { sub: reportActor.rows[0]!.adminId },
        (client) =>
          client.query<{ result: { expense_paise: number } }>(
            `select public.expense_report($1, $2, $3) as result`,
            [reportActor.rows[0]!.societyId, '2026-04-01', '2026-12-03'],
          ),
      );
      expect(completeUatSeed.rows[0]).toMatchObject({
        vendorPathValid: true,
        postedEntryCount: 1,
        activePollChoices: 2,
        activePollEligible: 1,
        completedOptionTotal: 31,
        residentMeetingInvites: 3,
        completedConsents: expect.any(Number),
        completedProofs: expect.any(Number),
        sosTransitionEvents: 8,
        heldMeetingIsPast: true,
      });
      expect(report.rows[0]!.result.expense_paise).toBe(125000);
      const routeFixture = await database.asSuperuser((client) =>
        client.query<{
          societyId: string;
          adminId: string;
          committeeId: string;
          residentId: string;
          vendorId: string;
          completedVoteId: string;
        }>(`
          select
            society.id as "societyId",
            (select profile.id
             from public.profiles as profile
             join public.memberships as membership
               on membership.society_id = society.id
              and membership.user_id = profile.id
             where profile.email =
               'admin.green-meadows@demo.homeish.invalid'::extensions.citext
             limit 1) as "adminId",
            (select profile.id
             from public.profiles as profile
             join public.memberships as membership
               on membership.society_id = society.id
              and membership.user_id = profile.id
             where profile.email =
               'committee-1.green-meadows@demo.homeish.invalid'::extensions.citext
             limit 1) as "committeeId",
            (select profile.id
             from public.profiles as profile
             join public.memberships as membership
               on membership.society_id = society.id
              and membership.user_id = profile.id
             where profile.email =
               'resident-owner.green-meadows@demo.homeish.invalid'::extensions.citext
             limit 1) as "residentId",
            (select vendor.id
             from public.vendors as vendor
             where vendor.society_id = society.id
               and vendor.name = 'Demo Works Contractor'
             limit 1) as "vendorId",
            (select vote.id
             from public.poll_votes as vote
             where vote.society_id = society.id
               and vote.title = 'Demo poll completed'
             limit 1) as "completedVoteId"
          from public.societies as society
          where society.is_demo and society.slug = 'green-meadows'
        `),
      );
      const ids = routeFixture.rows[0]!;
      const vendorRead = await database.asRole(
        'authenticated',
        { sub: ids.adminId },
        (client) =>
          client.query<{ result: unknown }>(
            `select public.vendor_get($1, $2) as result`,
            [ids.societyId, ids.vendorId],
          ),
      );
      expect(
        vendorDetailSchema.parse(vendorRead.rows[0]!.result).documents,
      ).toHaveLength(1);

      const amenityRead = await database.asRole(
        'authenticated',
        { sub: ids.adminId },
        (client) =>
          client.query<{ result: unknown }>(
            `select public.amenity_workspace($1, $2) as result`,
            [ids.societyId, '2026-12-13'],
          ),
      );
      expect(
        amenityWorkspaceSchema
          .parse(amenityRead.rows[0]!.result)
          .bookings.some((booking) => booking.status === 'cancelled'),
      ).toBe(true);

      const pollDetail = await database.asRole(
        'authenticated',
        { sub: ids.committeeId },
        (client) =>
          client.query<{ result: unknown }>(
            `select public.poll_admin_get($1, $2) as result`,
            [ids.societyId, ids.completedVoteId],
          ),
      );
      const pollResults = await database.asRole(
        'authenticated',
        { sub: ids.committeeId },
        (client) =>
          client.query<{ result: unknown }>(
            `select public.poll_results_get($1, $2) as result`,
            [ids.societyId, ids.completedVoteId],
          ),
      );
      const pollParticipation = await database.asRole(
        'authenticated',
        { sub: ids.committeeId },
        (client) =>
          client.query<{ result: unknown }>(
            `select public.poll_participation_get($1, $2) as result`,
            [ids.societyId, ids.completedVoteId],
          ),
      );
      expect(pollAdminGetSchema.parse(pollDetail.rows[0]!.result)).toBeTruthy();
      expect(
        pollResultsSchema
          .extend({
            advisoryResponse:
              pollResultsSchema.shape.advisoryResponse.default(null),
          })
          .parse(pollResults.rows[0]!.result),
      ).toMatchObject({
        eligible: 43,
        submitted: 31,
      });
      expect(
        pollParticipationSchema.parse(pollParticipation.rows[0]!.result),
      ).toMatchObject({ eligible: 43, submitted: 31 });

      const meetingRead = await database.asRole(
        'authenticated',
        { sub: ids.residentId },
        (client) =>
          client.query<{ result: unknown }>(
            `select public.meeting_member_list($1) as result`,
            [ids.societyId],
          ),
      );
      expect(
        meetingMemberListSchema.parse(meetingRead.rows[0]!.result).meetings,
      ).toHaveLength(3);

      expect(completeUatSeed.rows[0]!.completedConsents).toBeGreaterThan(0);
      expect(completeUatSeed.rows[0]!.completedProofs).toBe(
        completeUatSeed.rows[0]!.completedConsents,
      );
      await expect(
        database.asSuperuser((client) =>
          client.query(`
            do $$
            begin
              perform pg_catalog.set_config('homeish.demo_repair', 'on', true);
              update public.meetings
              set description = 'Unauthorized frozen change'
              where title = 'Demo meeting held'
                and client_request_id = 'demo-meeting-held';
            end;
            $$;
          `),
        ),
      ).rejects.toThrow('frozen');

      await database.asSuperuser((client) =>
        client.query(`
          select private.demo_repair_complete_uat_records(
            pg_catalog.jsonb_build_object(
              'societyId', society.id,
              'slug', society.slug
            ),
            '2026-12-03'::date
          )
          from public.societies as society
          where society.slug = 'green-meadows' and society.is_demo
        `),
      );
      const stableEvidence = await database.asSuperuser((client) =>
        client.query<{ entries: number; events: number }>(`
          select
            (
              select count(*)::integer
              from public.expense_book_entries as entry
              join public.expenses as expense
                on expense.society_id = entry.society_id
               and expense.id = entry.expense_id
              where expense.payee = 'Demo Plumbing Supplier'
            ) as entries,
            (
              select count(*)::integer
              from public.sos_alert_events as event
              join public.sos_alerts as alert
                on alert.society_id = event.society_id
               and alert.id = event.alert_id
              where alert.note like 'Synthetic%'
            ) as events
        `),
      );
      expect(stableEvidence.rows[0]).toEqual({ entries: 1, events: 8 });

      await database.asSuperuser((client) =>
        client.query(`
          do $$
          declare
            demo_society record;
          begin
            for demo_society in
              select pg_catalog.jsonb_build_object(
                'societyId', society.id,
                'slug', society.slug
              ) as value
              from public.societies as society
              where society.is_demo
            loop
              perform private.demo_repair_complete_uat_records(
                demo_society.value,
                current_date
              );
            end loop;
          end;
          $$;
        `),
      );

      const nonDemoSocietyId = await database.asSuperuser(async (client) => {
        const society = await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('P67 non-demo repair safety', $1)
           returning id`,
          [reportActor.rows[0]!.adminId],
        );
        const vendor = await client.query<{ id: string }>(
          `insert into public.vendors (
             society_id, name, category, client_request_id, created_by
           )
           values ($1, 'Safety Vendor', 'Repairs', $2, $3)
           returning id`,
          [
            society.rows[0]!.id,
            crypto.randomUUID(),
            reportActor.rows[0]!.adminId,
          ],
        );
        await client.query(
          `insert into public.vendor_documents (
             society_id, vendor_id, title, path, content_type, size_bytes,
             client_request_id, created_by
           )
           values ($1, $2, 'Demo contractor certificate',
             'unsafe/non-demo-certificate.pdf', 'application/pdf', 1024, $3, $4)`,
          [
            society.rows[0]!.id,
            vendor.rows[0]!.id,
            crypto.randomUUID(),
            reportActor.rows[0]!.adminId,
          ],
        );
        return society.rows[0]!.id;
      });
      await database.asSuperuser((client) =>
        client.query(
          `select private.demo_repair_complete_uat_records(
             pg_catalog.jsonb_build_object(
               'societyId', $1::uuid,
               'slug', 'green-meadows'
             ),
             '2026-12-03'::date
           )`,
          [nonDemoSocietyId],
        ),
      );
      const boundary = await database.asSuperuser((client) =>
        client.query<{ path: string }>(
          `select path
           from public.vendor_documents
           where society_id = $1
             and title = 'Demo contractor certificate'`,
          [nonDemoSocietyId],
        ),
      );
      expect(boundary.rows[0]!.path).toBe('unsafe/non-demo-certificate.pdf');

      const guardState = await database.asSuperuser((client) =>
        client.query<{ name: string; enabled: string }>(`
          select trigger.tgname as name, trigger.tgenabled as enabled
          from pg_catalog.pg_trigger as trigger
          join pg_catalog.pg_class as relation
            on relation.oid = trigger.tgrelid
          where trigger.tgname in (
            'meeting_invited_units_guard',
            'poll_options_update_guard'
          )
            and not trigger.tgisinternal
          order by trigger.tgname
        `),
      );
      expect(guardState.rows).toEqual([
        { name: 'meeting_invited_units_guard', enabled: 'O' },
        { name: 'poll_options_update_guard', enabled: 'O' },
      ]);
    } finally {
      await database.drop();
    }
  });
});
