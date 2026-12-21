// Verify the deterministic P61 demo societies, roles, modules and occupancy.
import { describe, expect, it } from 'vitest';
import { createTestDatabase, dbError, hasDatabase } from './support/database';

describe.skipIf(!hasDatabase)('database P61 demo seed', () => {
  it('seeds both synthetic societies with fixed roles and realistic occupancy', async () => {
    const database = await createTestDatabase();
    try {
      const seeded = await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query<{ result: Record<string, unknown> }>(
            `select public.demo_seed_apply($1, $2) as result`,
            ['2026-12-03', 'p61-seed-test'],
          ),
        { commit: true },
      );
      expect(seeded.rows[0]!.result).toMatchObject({
        resetDay: '2026-12-03',
        requestTrace: 'p61-seed-test',
      });

      const expenseSettings = await database.asSuperuser((client) =>
        client.query<{
          thresholdPaise: number;
          incomeAccountId: string | null;
          developerManagedCount: number;
          settingsAuditCount: number;
        }>(`
          select
            private.expense_threshold(config.society_id)::integer as "thresholdPaise",
            config.settings ->> 'billing_income_account_id' as "incomeAccountId",
            (
              select count(*)::integer
              from public.module_setting_access as access
              where access.society_id = config.society_id
                and access.module_key = 'expense'
                and access.setting_key in (
                  'approval_threshold_paise',
                  'billing_income_account_id'
                )
                and not access.admin_can_edit
            ) as "developerManagedCount",
            (
              select count(*)::integer
              from public.audit_logs as audit
              where audit.society_id = config.society_id
                and audit.action = 'expense.settings.update'
            ) as "settingsAuditCount"
          from public.module_configs as config
          join public.societies as society on society.id = config.society_id
          where society.slug = 'green-meadows'
            and config.module_key = 'expense'
        `),
      );
      expect(expenseSettings.rows).toEqual([
        {
          thresholdPaise: 5000000,
          incomeAccountId: null,
          developerManagedCount: 2,
          settingsAuditCount: 0,
        },
      ]);

      const amenitySettings = await database.asSuperuser((client) =>
        client.query<{
          equipmentHireEnabled: boolean;
          damageMode: string;
          settingsAuditCount: number;
          paidReservationCount: number;
          standaloneHireCount: number;
        }>(`
          select
            coalesce((config.settings ->> 'equipment_hire_enabled')::boolean, false)
              as "equipmentHireEnabled",
            coalesce(config.settings ->> 'damage_mode', 'deposit_first') as "damageMode",
            (
              select count(*)::integer
              from public.audit_logs as audit
              where audit.society_id = config.society_id
                and audit.action = 'amenity.facility_settings.update'
            ) as "settingsAuditCount",
            (
              select count(*)::integer
              from public.amenity_equipment_reservations as reservation
              join public.amenity_equipment as equipment
                on equipment.society_id = reservation.society_id
                and equipment.id = reservation.equipment_id
              where reservation.society_id = config.society_id
                and (equipment.fee_paise > 0 or equipment.deposit_paise > 0)
            ) as "paidReservationCount",
            (
              select count(*)::integer
              from public.amenity_equipment_hires as hire
              where hire.society_id = config.society_id
            ) as "standaloneHireCount"
          from public.module_configs as config
          join public.societies as society on society.id = config.society_id
          where society.slug = 'green-meadows'
            and config.module_key = 'amenity'
        `),
      );
      expect(amenitySettings.rows).toEqual([
        {
          equipmentHireEnabled: false,
          damageMode: 'deposit_first',
          settingsAuditCount: 0,
          paidReservationCount: 0,
          standaloneHireCount: 0,
        },
      ]);

      const plans = await database.asSuperuser((client) =>
        client.query<{ slug: string; plan: string | null }>(
          `select slug, plan from public.societies where is_demo order by slug`,
        ),
      );
      expect(plans.rows).toEqual([
        { slug: 'green-meadows', plan: 'ultra' },
        { slug: 'gulmohar', plan: 'basic' },
      ]);

      const rejectedReading = await database.asSuperuser((client) =>
        client.query<{
          source: string;
          photoPath: string | null;
          photoContentType: string | null;
          photoSizeBytes: number | null;
          creatorEmail: string;
          rejectionReason: string;
        }>(`
          select
            reading.source,
            reading.photo_path as "photoPath",
            reading.photo_content_type as "photoContentType",
            reading.photo_size_bytes as "photoSizeBytes",
            creator.email as "creatorEmail",
            reading.rejection_reason as "rejectionReason"
          from public.metering_readings as reading
          join public.societies as society
            on society.id = reading.society_id
          join public.profiles as creator
            on creator.id = reading.created_by
          where society.slug = 'green-meadows'
            and reading.status = 'rejected'
        `),
      );
      expect(rejectedReading.rows).toEqual([
        {
          source: 'admin',
          photoPath: null,
          photoContentType: null,
          photoSizeBytes: null,
          creatorEmail: 'admin.green-meadows@demo.homeish.invalid',
          rejectionReason:
            'Reading lower than last month; meter photo needed for recheck.',
        },
      ]);

      const unauthorizedRepair = await dbError(
        database.asSuperuser((client) =>
          client.query(`
            do $$
            begin
              perform private.demo_operation_begin('seed');
              update public.metering_readings as reading
              set status = 'pending'
              from public.societies as society
              where society.id = reading.society_id
                and society.slug = 'green-meadows'
                and reading.rejection_reason =
                  'Reading lower than last month; meter photo needed for recheck.'
                and reading.status = 'rejected';
            end;
            $$
          `),
        ),
      );
      expect(unauthorizedRepair.code).toBe('23514');

      const rows = await database.asSuperuser((client) =>
        client.query<{
          societyName: string;
          flatCount: number;
          occupiedCount: number;
          tenantCount: number;
          familyCount: number;
          adminCount: number;
          committeeCount: number;
          guardCount: number;
          supervisorCount: number;
          gateMode: string;
          language: string;
        }>(`
          with role_counts as (
            select
              membership.society_id,
              count(*) filter (where membership.roles @> ARRAY['admin']::text[]) as admin_count,
              count(*) filter (where membership.roles @> ARRAY['committee']::text[]) as committee_count,
              count(*) filter (where membership.roles @> ARRAY['guard']::text[]) as guard_count,
              count(*) filter (where membership.roles @> ARRAY['hk_supervisor']::text[]) as supervisor_count
            from public.memberships as membership
            where membership.status = 'active'
            group by membership.society_id
          ),
          occupancy as (
            select
              unit.society_id,
              count(distinct case when occupant.status = 'active'
                and occupant.is_primary then occupant.unit_id end) as occupied_count,
              count(*) filter (where occupant.status = 'active'
                and occupant.is_primary and occupant.relationship = 'tenant') as tenant_count,
              count(*) filter (where occupant.status = 'active'
                and occupant.relationship = 'family') as family_count
            from public.units as unit
            left join public.unit_occupants as occupant
              on occupant.society_id = unit.society_id
              and occupant.unit_id = unit.id
            group by unit.society_id
          )
          select
            society.name as "societyName",
            (select count(*) from public.units as unit
              where unit.society_id = society.id)::integer as "flatCount",
            occupancy.occupied_count::integer as "occupiedCount",
            occupancy.tenant_count::integer as "tenantCount",
            occupancy.family_count::integer as "familyCount",
            role_counts.admin_count::integer as "adminCount",
            role_counts.committee_count::integer as "committeeCount",
            role_counts.guard_count::integer as "guardCount",
            role_counts.supervisor_count::integer as "supervisorCount",
            society.gate_login_mode as "gateMode",
            case when society.slug = 'gulmohar' then 'hi' else 'en' end as language
          from public.societies as society
          join occupancy on occupancy.society_id = society.id
          join role_counts on role_counts.society_id = society.id
          where society.is_demo
          order by society.name
        `),
      );
      expect(rows.rows).toEqual([
        expect.objectContaining({
          societyName: 'Green Meadows Residency',
          flatCount: 90,
          tenantCount: 14,
          adminCount: 1,
          committeeCount: 3,
          guardCount: 4,
          supervisorCount: 1,
          gateMode: 'individual',
          language: 'en',
        }),
        expect.objectContaining({
          societyName: 'Gulmohar Apartments',
          flatCount: 30,
          tenantCount: 5,
          adminCount: 1,
          committeeCount: 3,
          guardCount: 4,
          supervisorCount: 1,
          gateMode: 'shared',
          language: 'hi',
        }),
      ]);
      expect(rows.rows[0]!.occupiedCount).toBeGreaterThan(70);
      expect(rows.rows[0]!.familyCount).toBeGreaterThan(0);
      expect(rows.rows[1]!.occupiedCount).toBeGreaterThan(20);
      expect(rows.rows[1]!.familyCount).toBeGreaterThan(0);

      const modules = await database.asSuperuser((client) =>
        client.query<{
          slug: string;
          enabled: string[];
        }>(`
          select
            society.slug,
            array_agg(config.module_key order by config.module_key)
              filter (where config.enabled) as enabled
          from public.societies as society
          join public.module_configs as config
            on config.society_id = society.id
          where society.is_demo
          group by society.slug
          order by society.slug
        `),
      );
      expect(modules.rows).toEqual([
        {
          slug: 'green-meadows',
          enabled: [
            'amc',
            'amenity',
            'asset',
            'billing',
            'community',
            'core',
            'delivery',
            'directory',
            'document',
            'event',
            'expense',
            'home_services',
            'housekeeping',
            'language',
            'major_works',
            'meeting',
            'metering',
            'notice',
            'parking',
            'patrol',
            'poll',
            'service_request',
            'sos',
            'staff',
            'tenancy',
            'vendor',
            'visitor',
          ],
        },
        {
          slug: 'gulmohar',
          enabled: [
            'billing',
            'core',
            'delivery',
            'language',
            'service_request',
            'visitor',
          ],
        },
      ]);

      const accountSafety = await database.asSuperuser((client) =>
        client.query<{
          fixedAccounts: number;
          foreignAccounts: number;
          invalidAuthShape: number;
          missingIdentities: number;
          nonReservedMembers: number;
        }>(`
          select
            (
              select count(*)
              from public.profiles
              where email in (
                'admin.green-meadows@demo.homeish.invalid',
                'resident-owner.green-meadows@demo.homeish.invalid',
                'tenant.green-meadows@demo.homeish.invalid',
                'guard-1.green-meadows@demo.homeish.invalid',
                'housekeeping.green-meadows@demo.homeish.invalid'
              )
            )::integer as "fixedAccounts",
            (
              select count(*)
              from public.profiles
              where email !~* '@demo[.]homeish[.]invalid$'
            )::integer as "foreignAccounts",
            (
              select count(*)
              from public.profiles as profile
              where profile.email ~* '@demo[.]homeish[.]invalid$'
                and not exists (
                  select 1
                  from auth.identities as identity
                  where identity.user_id = profile.id
                    and identity.provider = 'email'
                    and identity.provider_id = profile.id::text
                    and identity.email = profile.email::text
                    and identity.updated_at is not null
                )
            )::integer as "missingIdentities",
            (
              select count(*)
              from auth.users as account
              where account.email ~* '@demo[.]homeish[.]invalid$'
                and (
                  account.instance_id IS DISTINCT FROM
                    '00000000-0000-0000-0000-000000000000'::uuid
                  or account.aud is distinct from 'authenticated'
                  or account.role is distinct from 'authenticated'
                  or account.raw_app_meta_data is distinct from
                    jsonb_build_object(
                      'provider', 'email',
                      'providers', ARRAY['email']
                    )
                  or account.raw_user_meta_data is distinct from
                    jsonb_build_object('email_verified', true)
                  or account.confirmed_at is null
                  or account.encrypted_password is null
                  or account.confirmation_token is null
                  or account.recovery_token is null
                  or account.email_change_token_new is null
                  or account.email_change is null
                )
            )::integer as "invalidAuthShape",
            (
              select count(*)
              from public.memberships as membership
              join public.profiles as profile on profile.id = membership.user_id
              join public.societies as society on society.id = membership.society_id
              where society.is_demo
                and profile.email !~* '@demo[.]homeish[.]invalid$'
            )::integer as "nonReservedMembers"
        `),
      );
      expect(accountSafety.rows[0]).toEqual({
        fixedAccounts: 5,
        foreignAccounts: 0,
        invalidAuthShape: 0,
        missingIdentities: 0,
        nonReservedMembers: 0,
      });

      const mvpCoverage = await database.asSuperuser((client) =>
        client.query<{
          slug: string;
          visitorStatuses: string[];
          deliveryStatuses: string[];
          billStatuses: string[];
          activeChargeTypes: number;
          paymentStatuses: string[];
          requestStatuses: string[];
        }>(`
          select
            society.slug,
            (select array_agg(distinct entry.status order by entry.status)
             from public.visitor_entries as entry
             where entry.society_id = society.id) as "visitorStatuses",
            (select array_agg(distinct entry.status order by entry.status)
             from public.delivery_entries as entry
             where entry.society_id = society.id) as "deliveryStatuses",
            (select array_agg(distinct bill.status order by bill.status)
             from public.billing_bills as bill
             where bill.society_id = society.id) as "billStatuses",
            (select count(*)::integer
             from public.billing_charge_types as charge
             where charge.society_id = society.id
               and charge.active) as "activeChargeTypes",
            (select array_agg(distinct payment.status order by payment.status)
             from public.billing_payments as payment
             where payment.society_id = society.id) as "paymentStatuses",
            (select array_agg(distinct request.status order by request.status)
             from public.service_requests as request
             where request.society_id = society.id) as "requestStatuses"
          from public.societies as society
          where society.is_demo
          order by society.slug
        `),
      );
      for (const row of mvpCoverage.rows) {
        expect(row.visitorStatuses).toHaveLength(6);
        expect(row.deliveryStatuses).toEqual([
          'allowed',
          'closed',
          'collected',
          'denied',
          'desk_requested',
          'disposed',
          'left_at_gate',
          'lost',
          'pending_response',
          'refused',
          'returned',
        ]);
        expect(row.billStatuses).toHaveLength(5);
        expect(row.activeChargeTypes).toBeGreaterThan(0);
        // The reset day is the 3rd, so the held claim must not depend on the 4th arriving.
        expect(row.paymentStatuses).toEqual(
          expect.arrayContaining([
            'awaiting_confirmation',
            'confirmed',
            'rejected',
          ]),
        );
        expect(row.requestStatuses).toHaveLength(7);
      }

      const billingIntegrity = await database.asSuperuser((client) =>
        client.query<{
          invalidBillAllocations: number;
          invalidUnitLedgers: number;
        }>(`
          select
            (
              select count(*)::integer
              from (
                select bill.id
                from public.billing_bills as bill
                left join public.billing_payment_allocations as allocation
                  on allocation.society_id = bill.society_id
                  and allocation.bill_id = bill.id
                group by bill.id, bill.paid_paise
                having bill.paid_paise <>
                  coalesce(sum(allocation.amount_paise), 0)
              ) as invalid_bills
            ) as "invalidBillAllocations",
            (
              select count(*)::integer
              from (
                with bill_totals as (
                  select society_id, unit_id,
                    sum(total_paise)::numeric as billed,
                    sum(waived_paise)::numeric as waived
                  from public.billing_bills
                  group by society_id, unit_id
                ),
                payment_totals as (
                  select society_id, unit_id,
                    sum(amount_paise)::numeric as paid
                  from public.billing_payments
                  where status in ('confirmed', 'corrected')
                  group by society_id, unit_id
                ),
                ledger_totals as (
                  select society_id, unit_id,
                    sum(
                      case direction
                        when 'debit' then amount_paise
                        else -amount_paise
                      end
                    )::numeric as balance
                  from public.billing_ledger_entries
                  where kind <> 'adjustment'
                  group by society_id, unit_id
                )
                select unit.id
                from public.units as unit
                left join bill_totals as bills
                  on bills.society_id = unit.society_id
                  and bills.unit_id = unit.id
                left join payment_totals as payments
                  on payments.society_id = unit.society_id
                  and payments.unit_id = unit.id
                left join ledger_totals as ledger
                  on ledger.society_id = unit.society_id
                  and ledger.unit_id = unit.id
                where coalesce(ledger.balance, 0) <>
                  coalesce(bills.billed, 0)
                  - coalesce(payments.paid, 0)
                  - coalesce(bills.waived, 0)
              ) as invalid_units
            ) as "invalidUnitLedgers"
        `),
      );
      expect(billingIntegrity.rows[0]).toEqual({
        invalidBillAllocations: 0,
        invalidUnitLedgers: 0,
      });

      const fullModuleCoverage = await database.asSuperuser((client) =>
        client.query<{
          tableCounts: Record<string, number>;
          statuses: Record<string, string[]>;
        }>(`
          with target as (
            select id
            from public.societies
            where slug = 'green-meadows' and is_demo
          )
          select
            jsonb_build_object(
              'staff', (select count(*) from public.staff_members
                where society_id = target.id),
              'housekeeping', (select count(*) from public.housekeeping_items
                where society_id = target.id),
              'amc', (select count(*) from public.amc_contracts
                where society_id = target.id),
              'notice', (select count(*) from public.notices
                where society_id = target.id),
              'amenity', (select count(*) from public.amenities
                where society_id = target.id),
              'directory', (select count(*) from public.directory_vehicles
                where society_id = target.id),
              'expense', (select count(*) from public.expenses
                where society_id = target.id),
              'tenancy', (select count(*) from public.tenancy_moves
                where society_id = target.id),
              'document', (select count(*) from public.documents
                where society_id = target.id),
              'parking', (select count(*) from public.parking_allocations
                where society_id = target.id),
              'sos', (select count(*) from public.sos_alerts
                where society_id = target.id),
              'vendor', (select count(*) from public.vendor_purchase_requests
                where society_id = target.id),
              'patrol', (select count(*) from public.patrol_scans
                where society_id = target.id),
              'metering', (select count(*) from public.metering_readings
                where society_id = target.id),
              'asset', (select count(*) from public.assets
                where society_id = target.id),
              'homeServices', (select count(*) from public.home_services_providers
                where society_id = target.id),
              'poll', (select count(*) from public.poll_votes
                where society_id = target.id),
              'meeting', (select count(*) from public.meetings
                where society_id = target.id),
              'event', (select count(*) from public.events
                where society_id = target.id),
              'community', (select count(*) from public.community_posts
                where society_id = target.id),
              'majorWorks', (select count(*) from public.major_works_projects
                where society_id = target.id)
            ) as "tableCounts",
            jsonb_build_object(
              'expense', (select array_agg(distinct status order by status)
                from public.expenses where society_id = target.id),
              'tenancy', (select array_agg(distinct status order by status)
                from public.tenancy_moves where society_id = target.id),
              'parking', (select array_agg(distinct status order by status)
                from public.parking_requests where society_id = target.id),
              'sos', (select array_agg(distinct status order by status)
                from public.sos_alerts where society_id = target.id),
              'vendor', (select array_agg(distinct status order by status)
                from public.vendor_purchase_requests where society_id = target.id),
              'metering', (select array_agg(distinct status order by status)
                from public.metering_readings where society_id = target.id),
              'asset', (select array_agg(distinct status order by status)
                from public.assets where society_id = target.id),
              'homeServices', (select array_agg(distinct status order by status)
                from public.home_services_providers where society_id = target.id),
              'poll', (select array_agg(distinct status order by status)
                from public.poll_votes where society_id = target.id),
              'meeting', (select array_agg(distinct status order by status)
                from public.meetings where society_id = target.id),
              'event', (select array_agg(distinct status order by status)
                from public.events where society_id = target.id),
              'community', (select array_agg(distinct status order by status)
                from public.community_posts where society_id = target.id),
              'majorWorks', (select array_agg(distinct status order by status)
                from public.major_works_projects where society_id = target.id)
            ) as statuses
          from target
        `),
      );
      for (const count of Object.values(
        fullModuleCoverage.rows[0]!.tableCounts,
      )) {
        expect(count).toBeGreaterThan(0);
      }
      expect(fullModuleCoverage.rows[0]!.statuses).toMatchObject({
        expense: expect.arrayContaining([
          'pending_approval',
          'posted',
          'rejected',
        ]),
        tenancy: expect.arrayContaining([
          'awaiting_consent',
          'pending_review',
          'approved',
          'rejected',
          'cancelled',
          'completed',
        ]),
        parking: expect.arrayContaining(['waiting', 'fulfilled', 'cancelled']),
        sos: expect.arrayContaining([
          'raised',
          'acknowledged',
          'closed',
          'cancelled',
        ]),
        vendor: expect.arrayContaining([
          'draft',
          'submitted',
          'approved',
          'rejected',
          'cancelled',
        ]),
        metering: expect.arrayContaining(['pending', 'approved', 'rejected']),
        asset: expect.arrayContaining(['active', 'under_repair', 'retired']),
        homeServices: expect.arrayContaining([
          'pending',
          'approved',
          'rejected',
        ]),
        poll: expect.arrayContaining([
          'draft',
          'scheduled',
          'active',
          'completed',
          'cancelled',
        ]),
        meeting: expect.arrayContaining([
          'draft',
          'scheduled',
          'held',
          'cancelled',
        ]),
        event: expect.arrayContaining(['draft', 'published', 'cancelled']),
        community: expect.arrayContaining([
          'pending',
          'approved',
          'rejected',
          'hidden',
          'removed',
          'withdrawn',
        ]),
        majorWorks: expect.arrayContaining([
          'planned',
          'quoting',
          'approved',
          'in_progress',
          'on_hold',
          'completed',
          'cancelled',
        ]),
      });

      expect(
        (
          await dbError(
            database.asRole(
              'service_role',
              { role: 'service_role' },
              (client) =>
                client.query('select public.demo_seed_apply($1, $2)', [
                  '2026-12-03',
                  'p61-seed-repeat',
                ]),
              { commit: true },
            ),
          )
        ).code,
      ).toBe('23505');
    } finally {
      await database.drop();
    }
  });
});
