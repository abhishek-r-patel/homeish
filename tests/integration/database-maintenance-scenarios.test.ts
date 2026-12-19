// Verify P77A exact maintenance comparison and no-billing guarantees.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

type BudgetData = {
  budget: { version: number };
  current_plan: {
    kind: string;
    category_id: string | null;
    income_type: string | null;
  }[];
};
type MaintenanceComparison = {
  scenarios: {
    target_paise: string;
    rows: { amount_paise: string }[];
  }[];
};
type BillingPreviewData = {
  lines: { amount_paise: number }[];
  new_total_paise: string;
  preview_hash: string;
};
type EstimateData = { total_paise: string };

describe.skipIf(!hasDatabase)('database maintenance scenarios', () => {
  let database: TestDatabase;
  let societyId: string;
  let adminId: string;
  let committeeId: string;
  let residentId: string;
  let budgetId: string;
  let budgetVersion: number;
  let chargeId: string;
  let recoverableCategoryId: string;
  let spendingHeads: {
    category_id: string | null;
    income_type: string | null;
  }[];
  let unitIds: string[];

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      for (const [role, email] of [
        ['admin', 'maintenance-admin@example.test'],
        ['committee', 'maintenance-committee@example.test'],
        ['resident', 'maintenance-resident@example.test'],
      ]) {
        const userId = await newAuthUser(client, email);
        if (role === 'admin') adminId = userId;
        if (role === 'committee') committeeId = userId;
        if (role === 'resident') residentId = userId;
        await client.query(
          'insert into public.profiles(id,email,full_name) values($1,$2,$3)',
          [userId, email, `Maintenance ${role}`],
        );
      }
      societyId = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by)
           values('Maintenance Society',$1) returning id`,
          [adminId],
        )
      ).rows[0]!.id;
      for (const [role, userId] of [
        ['admin', adminId],
        ['committee', committeeId],
        ['resident', residentId],
      ] as const) {
        await client.query(
          `insert into public.memberships(society_id,user_id,roles,status)
           values($1,$2,$3,'active')`,
          [societyId, userId, [role]],
        );
      }
      await client.query(
        `insert into public.module_configs(society_id,module_key,enabled,settings)
         values($1,'core',true,'{}'),($1,'expense',true,'{}'),
           ($1,'billing',true,'{"rounding":"paise"}')`,
        [societyId],
      );
      const unitRows = await client.query<{ id: string }>(
        `insert into public.units(society_id,number,area_sqft,created_by)
         values($1,'M-1',100,$2),($1,'M-2',100,$2),($1,'M-3',100,$2)
         returning id`,
        [societyId, adminId],
      );
      unitIds = unitRows.rows.map((row) => row.id);
      const householdIds = [residentId];
      for (const index of [2, 3]) {
        const userId = await newAuthUser(
          client,
          `maintenance-resident-${index}@example.test`,
        );
        householdIds.push(userId);
        await client.query(
          'insert into public.profiles(id,email,full_name) values($1,$2,$3)',
          [
            userId,
            `maintenance-resident-${index}@example.test`,
            `Maintenance resident ${index}`,
          ],
        );
        await client.query(
          `insert into public.memberships(society_id,user_id,roles,status)
           values($1,$2,ARRAY['resident'],'active')`,
          [societyId, userId],
        );
      }
      for (const [index, unitId] of unitIds.entries()) {
        const membershipId = (
          await client.query<{ id: string }>(
            `select id from public.memberships
             where society_id=$1 and user_id=$2`,
            [societyId, householdIds[index]],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.unit_occupants(
             society_id,unit_id,membership_id,relationship,status,created_by
           ) values($1,$2,$3,'owner','active',$4)`,
          [societyId, unitId, membershipId, adminId],
        );
      }
      const categoryId = (
        await client.query<{ id: string }>(
          `insert into public.expense_categories(society_id,name,created_by)
           values($1,'Maintenance services',$2) returning id`,
          [societyId, adminId],
        )
      ).rows[0]!.id;
      recoverableCategoryId = categoryId;
      const lines = [
        {
          category_id: categoryId,
          income_type: null,
          phasing: 'equal_monthly',
          annual_paise: 1200,
          month_paise: Array.from({ length: 12 }, () => 100),
        },
      ];
      budgetId = await database.asRole(
        'authenticated',
        { sub: adminId },
        async (inner) =>
          (
            await inner.query<{ id: string }>(
              `select public.expense_budget_save_draft(
                 $1,2026,$2::jsonb,null,null,null,$3,'maintenance-budget'
               ) id`,
              [societyId, JSON.stringify(lines), crypto.randomUUID()],
            )
          ).rows[0]!.id,
        { commit: true },
      );
      await database.asRole(
        'authenticated',
        { sub: adminId },
        (inner) =>
          inner.query(
            `select public.expense_budget_approve(
               $1,$2,'committee','2026-01-10',null,null,null,1,$3,'maintenance-approve'
             )`,
            [societyId, budgetId, crypto.randomUUID()],
          ),
        { commit: true },
      );
      const approved = await database.asRole(
        'authenticated',
        { sub: adminId },
        async (inner) =>
          (
            await inner.query<{ data: BudgetData }>(
              'select public.expense_budget_get($1,2026) data',
              [societyId],
            )
          ).rows[0]!.data,
      );
      budgetVersion = approved.budget.version;
      spendingHeads = approved.current_plan
        .filter((head: { kind: string }) => head.kind === 'spending')
        .map(
          (head: {
            category_id: string | null;
            income_type: string | null;
          }) => ({
            category_id: head.category_id,
            income_type: head.income_type,
          }),
        );
      chargeId = await database.asRole(
        'authenticated',
        { sub: adminId },
        async (inner) =>
          (
            await inner.query<{ id: string }>(
              `select id from public.billing_charge_save(
                 $1,null,'Maintenance','fixed',34000,true,null,'maintenance-charge'
               )`,
              [societyId],
            )
          ).rows[0]!.id,
        { commit: true },
      );
    });
  });

  afterAll(async () => {
    await database?.drop();
  });

  function input(name = 'Equal maintenance', month = '2026-04-01') {
    return {
      scenario_id: null,
      name,
      budget_id: budgetId,
      expected_budget_version: budgetVersion,
      months: [month],
      heads: spendingHeads.map((head) => ({
        ...head,
        recovery:
          head.category_id === recoverableCategoryId ? 'partial' : 'full',
        recoverable_paise:
          head.category_id === recoverableCategoryId ? 1000 : 0,
      })),
      reserve: { amount_paise: 0, reference: '' },
      offsets: [],
      prior_surplus: { amount_paise: 0, reference: '' },
      already_provided_paise: 0,
      already_provided_reference: '',
      charges: [
        {
          charge_type_id: chargeId,
          target_paise: 1000,
          method: 'equal',
          fixed_paise: 0,
          area_rate_paise: 0,
          base_charge_type_id: null,
          percent_basis_points: null,
          custom_amounts: [],
          exempt_unit_ids: [],
          gap_funding: { amount_paise: 0, reference: '' },
        },
      ],
    };
  }

  it('balances exact paise without bills and enforces request and tenant boundaries', async () => {
    const requestId = crypto.randomUUID();
    const versionId = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.maintenance_scenario_save(
               $1,2026,$2::jsonb,null,$3,'maintenance-save'
             ) id`,
            [societyId, JSON.stringify(input()), requestId],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    expect(
      await dbError(
        database.asRole('authenticated', { sub: adminId }, (client) =>
          client.query(
            `select public.maintenance_scenario_save(
               $1,2026,$2::jsonb,null,$3,'maintenance-replay'
             )`,
            [
              societyId,
              JSON.stringify({ ...input(), name: 'Changed payload' }),
              requestId,
            ],
          ),
        ),
      ),
    ).toMatchObject({ code: '23505' });
    const comparison = await database.asRole(
      'authenticated',
      { sub: committeeId },
      async (client) =>
        (
          await client.query<{ data: MaintenanceComparison }>(
            'select public.maintenance_scenarios_get($1,2026,$2) data',
            [societyId, [versionId]],
          )
        ).rows[0]!.data,
    );
    expect(comparison.scenarios[0].target_paise).toBe('1000');
    expect(
      comparison.scenarios[0].rows
        .map((row: { amount_paise: string }) => row.amount_paise)
        .sort(),
    ).toEqual(['333', '333', '334']);
    expect(
      await database.asSuperuser((client) =>
        client.query<{ count: string }>(
          'select count(*) from public.billing_bills where society_id=$1',
          [societyId],
        ),
      ),
    ).toMatchObject({ rows: [expect.objectContaining({ count: '0' })] });
    expect(
      await dbError(
        database.asRole('authenticated', { sub: residentId }, (client) =>
          client.query(
            'select public.maintenance_scenarios_get($1,2026,null)',
            [societyId],
          ),
        ),
      ),
    ).toMatchObject({ code: '42501' });
    expect(
      await dbError(
        database.asRole('authenticated', { sub: adminId }, (client) =>
          client.query('select * from public.maintenance_scenarios'),
        ),
      ),
    ).toHaveProperty('code');
  });

  it('requires separate approval and communication before manual dated billing', async () => {
    const versionId = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.maintenance_scenario_save(
               $1,2026,$2::jsonb,null,$3,'maintenance-future-save'
             ) id`,
            [
              societyId,
              JSON.stringify(input('Future equal maintenance', '2027-01-01')),
              crypto.randomUUID(),
            ],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.expense_record_maintenance_approval(
             $1,$2,'2026-12-18','AGM 12/18',$3,'maintenance-approval'
           )`,
          [societyId, versionId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    const schedules = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ ids: string[] }>(
            `select public.billing_prepare_maintenance_schedule(
               $1,$2,$3::jsonb,'maintenance-prepare'
             ) ids`,
            [
              societyId,
              versionId,
              JSON.stringify([
                {
                  charge_type_id: chargeId,
                  months: ['2027-01-01'],
                },
              ]),
            ],
          )
        ).rows[0]!.ids,
      { commit: true },
    );
    expect(schedules).toHaveLength(1);
    expect(
      await dbError(
        database.asRole('authenticated', { sub: adminId }, (client) =>
          client.query(
            `select public.billing_bills_preview(
               $1,'2027-01-01',$2::uuid[],array[$3]::uuid[],'[]'::jsonb
             )`,
            [societyId, unitIds, chargeId],
          ),
        ),
      ),
    ).toMatchObject({ code: '23505' });
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.billing_communicate_maintenance_schedule(
             $1,$2,'external','2026-12-19','Notice N-12',$3,'maintenance-communicate'
           )`,
          [societyId, versionId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    const beforeGeneration = await database.asSuperuser((client) =>
      client.query<{ count: string }>(
        'select count(*) from public.billing_bills where society_id=$1',
        [societyId],
      ),
    );
    expect(beforeGeneration.rows[0]!.count).toBe('0');
    const preview = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ preview: BillingPreviewData }>(
            `select public.billing_bills_preview(
               $1,'2027-01-01',$2::uuid[],array[$3]::uuid[],'[]'::jsonb
             ) preview`,
            [societyId, unitIds, chargeId],
          )
        ).rows[0]!.preview,
    );
    expect(
      preview.lines
        .map((line: { amount_paise: number }) => line.amount_paise)
        .sort(),
    ).toEqual([333, 333, 334]);
    expect(preview.new_total_paise).toBe('1000');
    const datedEstimate = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ estimate: EstimateData }>(
            `select public.billing_maintenance_estimate(
               $1,'2027-01-01',$2,'[]'::jsonb
             ) estimate`,
            [societyId, unitIds[0]],
          )
        ).rows[0]!.estimate,
    );
    expect(datedEstimate.total_paise).toMatch(/^(333|334)$/);
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.billing_bills_generate(
             $1,'2027-01-01',$2::uuid[],array[$3]::uuid[],'[]'::jsonb,$4,
             'maintenance-generate'
           )`,
          [societyId, unitIds, chargeId, preview.preview_hash],
        ),
      { commit: true },
    );
    const links = await database.asSuperuser((client) =>
      client.query<{ count: string }>(
        `select count(*) from public.billing_bill_lines
         where society_id=$1 and maintenance_unit_amount_id is not null`,
        [societyId],
      ),
    );
    expect(links.rows[0]!.count).toBe('3');
    const billIds = (
      await database.asSuperuser((client) =>
        client.query<{ id: string; unit_id: string }>(
          `select id,unit_id from public.billing_bills
           where society_id=$1 and period_start='2027-01-01'`,
          [societyId],
        ),
      )
    ).rows;
    const ownBill = billIds.find((bill) => bill.unit_id === unitIds[0])!;
    const otherBill = billIds.find((bill) => bill.unit_id !== unitIds[0])!;
    const breakdown = await database.asRole(
      'authenticated',
      { sub: residentId },
      async (client) =>
        (
          await client.query<{ breakdown: unknown }>(
            'select public.billing_maintenance_breakdown($1,$2) breakdown',
            [societyId, ownBill.id],
          )
        ).rows[0]!.breakdown,
    );
    expect(breakdown).toEqual([
      expect.objectContaining({
        amount_paise: expect.stringMatching(/^(333|334)$/),
        approval_reference: 'AGM 12/18',
      }),
    ]);
    expect(
      await dbError(
        database.asRole('authenticated', { sub: residentId }, (client) =>
          client.query('select public.billing_maintenance_breakdown($1,$2)', [
            societyId,
            otherBill.id,
          ]),
        ),
      ),
    ).toMatchObject({ code: 'P0002' });
    expect(
      await dbError(
        database.asRole('authenticated', { sub: adminId }, (client) =>
          client.query(
            `select public.billing_bills_preview(
               $1,'2027-02-01',$2::uuid[],array[$3]::uuid[],'[]'::jsonb
             )`,
            [societyId, unitIds, chargeId],
          ),
        ),
      ),
    ).toMatchObject({ code: '23505' });
    await database.asRole(
      'authenticated',
      { sub: adminId },
      (client) =>
        client.query(
          `select public.billing_return_maintenance_to_setup(
             $1,$2,$3,'external','2026-12-19','AGM return note',
               $4,'maintenance-return'
           )`,
          [societyId, versionId, chargeId, crypto.randomUUID()],
        ),
      { commit: true },
    );
    const ordinary = await database.asRole(
      'authenticated',
      { sub: adminId },
      async (client) =>
        (
          await client.query<{ preview: BillingPreviewData }>(
            `select public.billing_bills_preview(
               $1,'2027-02-01',$2::uuid[],array[$3]::uuid[],'[]'::jsonb
             ) preview`,
            [societyId, unitIds, chargeId],
          )
        ).rows[0]!.preview,
    );
    expect(ordinary.new_total_paise).toBe('102000');
  });
});
