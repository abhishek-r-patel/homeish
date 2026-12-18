// Verify P75B source links keep P73/P74 evidence permissioned, versioned and separate.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

describe.skipIf(!hasDatabase)('database repair evidence', () => {
  let database: TestDatabase;
  let admin: string;
  let resident: string;
  let societyId: string;
  let requestId: string;
  let repairId: string;
  let repairVersion: number;
  let stopId: string;
  let lineId: string;
  let allocationId: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      admin = await newAuthUser(client, 'repair-evidence-admin@example.test');
      resident = await newAuthUser(
        client,
        'repair-evidence-resident@example.test',
      );
      await client.query(
        `insert into public.profiles (id, email, full_name)
         values ($1, $2, 'Evidence Admin'), ($3, $4, 'Evidence Resident')`,
        [
          admin,
          'repair-evidence-admin@example.test',
          resident,
          'repair-evidence-resident@example.test',
        ],
      );
      societyId = (
        await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('Repair Evidence Society', $1) returning id`,
          [admin],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.memberships (society_id, user_id, roles, status)
         values ($1, $2, ARRAY['admin']::text[], 'active'),
                ($1, $3, ARRAY['resident']::text[], 'active')`,
        [societyId, admin, resident],
      );
      await client.query(
        `insert into public.module_configs (society_id, module_key, enabled, settings)
         values ($1, 'core', true, '{}'::jsonb),
                ($1, 'service_request', true, '{"auto_close_days":3}'::jsonb),
                ($1, 'amc', true, '{}'::jsonb),
                ($1, 'vendor', true, '{}'::jsonb)`,
        [societyId],
      );
      const unitId = (
        await client.query<{ id: string }>(
          `insert into public.units (society_id, number, created_by, updated_by)
           values ($1, 'E-101', $2, $2) returning id`,
          [societyId, admin],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.unit_occupants
           (society_id, unit_id, membership_id, relationship, is_primary, status, created_by)
         select $1, $2, id, 'owner', true, 'active', $3
         from public.memberships where society_id = $1 and user_id = $4`,
        [societyId, unitId, admin, resident],
      );
      const categoryId = (
        await client.query<{ id: string }>(
          `select id from public.service_request_categories
           where society_id = $1 and name = 'Plumbing'`,
          [societyId],
        )
      ).rows[0]!.id;
      requestId = (
        await client.query<{ id: string }>(
          `insert into public.service_requests
             (society_id, category_id, location_type, unit_id, description,
              priority, client_request_id, created_by, updated_by)
           values ($1, $2, 'unit', $3, 'Repair with source evidence',
                   'medium', $4, $5, $5) returning id`,
          [societyId, categoryId, unitId, randomUUID(), resident],
        )
      ).rows[0]!.id;
      repairId = randomUUID();
      await client.query(
        `insert into public.request_repairs
           (id, society_id, primary_request_id, responsibility, created_by,
            client_request_id)
         values ($1, $2, $3, 'private', $4, $5)`,
        [repairId, societyId, requestId, admin, randomUUID()],
      );
      await client.query(
        `insert into public.repair_report_links
           (society_id, repair_id, request_id, audience, linked_by, client_request_id)
         values ($1, $2, $3, 'private', $4, $5)`,
        [societyId, repairId, requestId, admin, randomUUID()],
      );
      await client.query(
        `insert into public.repair_participants
           (society_id, repair_id, occupancy_id, membership_id, kind)
         select $1, $2, occupant.id, occupant.membership_id, 'original'
         from public.unit_occupants as occupant
         join public.memberships as membership
           on membership.society_id = occupant.society_id
          and membership.id = occupant.membership_id
         where occupant.society_id = $1 and occupant.unit_id = $3
           and membership.user_id = $4`,
        [societyId, repairId, unitId, resident],
      );
      repairVersion = 1;

      const contractId = (
        await client.query<{ id: string }>(
          `insert into public.amc_contracts
             (society_id, asset_label, vendor_name, vendor_contact, start_date,
              end_date, cost_paise, payment_terms, visit_frequency,
              created_by, updated_by, client_request_id)
           values ($1, 'Lift', 'Lift Vendor', 'Synthetic', '2027-01-01',
                   '2027-12-31', 100000, '', 'Monthly', $2, $2, $3)
           returning id`,
          [societyId, admin, randomUUID()],
        )
      ).rows[0]!.id;
      const planId = (
        await client.query<{ id: string }>(
          `insert into public.amc_service_plans
             (society_id, contract_id, revision, first_due_date,
              services_per_year, notice_days, confirmed_dates, created_by)
           values ($1, $2, 1, '2027-02-01', 1, 7,
                   ARRAY['2027-02-01']::date[], $3) returning id`,
          [societyId, contractId, admin],
        )
      ).rows[0]!.id;
      const roundId = (
        await client.query<{ id: string }>(
          `insert into public.amc_service_rounds
             (society_id, plan_id, contract_id, round_number, due_date)
           values ($1, $2, $3, 1, '2027-02-01') returning id`,
          [societyId, planId, contractId],
        )
      ).rows[0]!.id;
      stopId = (
        await client.query<{ id: string }>(
          `insert into public.amc_service_stops
             (society_id, plan_id, round_id, scope_label)
           values ($1, $2, $3, 'Lift service round') returning id`,
          [societyId, planId, roundId],
        )
      ).rows[0]!.id;

      const vendorId = (
        await client.query<{ id: string }>(
          `insert into public.vendors
             (society_id, name, category, client_request_id, created_by, updated_by)
           values ($1, 'Repair Vendor', 'Repairs', $2, $3, $3) returning id`,
          [societyId, randomUUID(), admin],
        )
      ).rows[0]!.id;
      const purchaseId = (
        await client.query<{ id: string }>(
          `insert into public.vendor_purchase_requests
             (society_id, title, estimated_amount_paise, client_request_id,
              created_by, updated_by)
           values ($1, 'Lift parts', 25000, $2, $3, $3) returning id`,
          [societyId, randomUUID(), admin],
        )
      ).rows[0]!.id;
      const orderId = (
        await client.query<{ id: string }>(
          `insert into public.vendor_work_orders
             (society_id, number, order_year, sequence, purchase_request_id,
              vendor_id, description, value_paise, issued_on,
              client_request_id, created_by, updated_by)
           values ($1, 'WO-2027-7777', 2027, 7777, $2, $3, 'Lift repair',
                   25000, '2027-01-01', $4, $5, $5) returning id`,
          [societyId, purchaseId, vendorId, randomUUID(), admin],
        )
      ).rows[0]!.id;
      const lineSetId = (
        await client.query<{ id: string }>(
          `insert into public.vendor_order_line_sets
             (society_id, work_order_id, revision, state, confirmed_at,
              confirmed_by, created_by)
           values ($1, $2, 1, 'confirmed', now(), $3, $3) returning id`,
          [societyId, orderId, admin],
        )
      ).rows[0]!.id;
      lineId = (
        await client.query<{ id: string }>(
          `insert into public.vendor_order_lines
             (society_id, line_set_id, ordinal, kind, description, unit,
              quantity_thousandths, amount_paise)
           values ($1, $2, 1, 'goods', 'Lift controller', 'unit', 1000, 25000)
           returning id`,
          [societyId, lineSetId],
        )
      ).rows[0]!.id;
      const billId = (
        await client.query<{ id: string }>(
          `insert into public.vendor_bills
             (society_id, vendor_id, invoice_number, invoice_date, amount_paise,
              effective_terms_days, due_date, client_request_id, created_by, updated_by)
           values ($1, $2, 'INV-REPAIR-1', '2027-01-05', 25000, 30,
                   '2027-02-04', $3, $4, $4) returning id`,
          [societyId, vendorId, randomUUID(), admin],
        )
      ).rows[0]!.id;
      const splitId = (
        await client.query<{ id: string }>(
          `insert into public.vendor_invoice_split_sets
             (society_id, bill_id, vendor_id, revision, state, bill_version,
              total_paise, has_differences, comparison, allocations,
              client_request_id, created_by)
           values ($1, $2, $3, 1, 'confirmed', 1, 25000, false,
                   '{}'::jsonb, '[]'::jsonb, $4, $5) returning id`,
          [societyId, billId, vendorId, randomUUID(), admin],
        )
      ).rows[0]!.id;
      allocationId = (
        await client.query<{ id: string }>(
          `insert into public.vendor_invoice_allocations
             (society_id, split_set_id, ordinal, kind, line_id, work_order_id,
              expected_order_version, expected_line_revision, description,
              quantity_thousandths, amount_paise)
           values ($1, $2, 1, 'order_line', $3, $4, 1, 1,
                   'Lift controller', 1000, 25000) returning id`,
          [societyId, splitId, lineId, orderId],
        )
      ).rows[0]!.id;
    });
  });

  afterAll(async () => {
    await database?.drop();
  });

  it('links permitted AMC and vendor evidence without changing either source', async () => {
    const choices = await database.asRole(
      'authenticated',
      { sub: admin },
      async (client) =>
        (
          await client.query<{
            result: { amc: unknown[]; vendor_lines: unknown[] };
          }>(`select public.request_repair_source_choices($1) as result`, [
            societyId,
          ])
        ).rows[0]!.result,
    );
    expect(choices.amc).toHaveLength(1);
    expect(choices.vendor_lines).toHaveLength(1);

    for (const [kind, sourceId, invoiceId] of [
      ['amc_stop', stopId, null],
      ['vendor_order_line', lineId, allocationId],
    ] as const) {
      const linked = await database.asRole(
        'authenticated',
        { sub: admin },
        async (client) =>
          (
            await client.query<{ result: { version: number } }>(
              `select public.request_repair_source_link(
                 $1, $2, $3, $4, $5, $6::int, $7::uuid, 'evidence-test'
               ) as result`,
              [
                societyId,
                repairId,
                kind,
                sourceId,
                invoiceId,
                repairVersion,
                randomUUID(),
              ],
            )
          ).rows[0]!.result,
        { commit: true },
      );
      repairVersion = linked.version;
    }
    const detail = await database.asRole(
      'authenticated',
      { sub: admin },
      async (client) =>
        (
          await client.query<{
            result: {
              sources: { source_changed: boolean; invoice_changed: boolean }[];
            };
          }>(`select public.request_repair_get($1, $2) as result`, [
            societyId,
            requestId,
          ])
        ).rows[0]!.result,
    );
    expect(detail.sources).toHaveLength(2);
    expect(detail.sources.every((source) => !source.source_changed)).toBe(true);
    expect(
      detail.sources.find((source) => source.invoice_changed)?.invoice_changed,
    ).not.toBe(true);
  });

  it('shows changed or disabled sources as review states and hides them from residents', async () => {
    await database.asSuperuser((client) =>
      client.query(
        `update public.amc_contracts
         set updated_at = now() + interval '1 minute'
         where society_id = $1`,
        [societyId],
      ),
    );
    await database.asSuperuser((client) =>
      client.query(
        `update public.module_configs set enabled = false
         where society_id = $1 and module_key = 'vendor'`,
        [societyId],
      ),
    );
    const adminDetail = await database.asRole(
      'authenticated',
      { sub: admin },
      (client) =>
        client.query<{
          result: {
            sources: { source_available: boolean; source_changed: boolean }[];
          };
        }>(`select public.request_repair_get($1, $2) as result`, [
          societyId,
          requestId,
        ]),
    );
    expect(
      adminDetail.rows[0]!.result.sources.some(
        (source) => source.source_changed,
      ),
    ).toBe(true);
    expect(
      adminDetail.rows[0]!.result.sources.some(
        (source) => !source.source_available,
      ),
    ).toBe(true);

    const residentDetail = await database.asRole(
      'authenticated',
      { sub: resident },
      (client) =>
        client.query<{ result: { sources: unknown[] } }>(
          `select public.request_repair_get($1, $2) as result`,
          [societyId, requestId],
        ),
    );
    expect(residentDetail.rows[0]!.result.sources).toEqual([]);
  });
});
