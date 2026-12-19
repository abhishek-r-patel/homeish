// Verify repair privacy, versioning, visits, stock locks and independent checks.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  newAuthUser,
  type TestDatabase,
  hasDatabase,
} from './support/database';

describe.skipIf(!hasDatabase)('database request repairs', () => {
  let database: TestDatabase;
  let societyId: string;
  let unitId: string;
  let categoryId: string;
  let users: Record<
    'admin' | 'admin2' | 'resident' | 'family' | 'outsider',
    string
  >;
  let memberships: Record<
    'admin' | 'admin2' | 'resident' | 'family' | 'outsider',
    string
  >;
  let counter = 0;

  const id = () =>
    `20000000-0000-4000-9000-${String((counter += 1)).padStart(12, '0')}`;

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      users = {} as typeof users;
      memberships = {} as typeof memberships;
      for (const name of [
        'admin',
        'admin2',
        'resident',
        'family',
        'outsider',
      ] as const) {
        users[name] = await newAuthUser(client, `repair-${name}@example.test`);
        await client.query(
          `insert into public.profiles (id, email, full_name) values ($1, $2, $3)`,
          [users[name], `repair-${name}@example.test`, `Synthetic ${name}`],
        );
      }
      societyId = (
        await client.query<{ id: string }>(
          `insert into public.societies (name, created_by) values ('Repair Society', $1) returning id`,
          [users.admin],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.module_configs (society_id, module_key, enabled, settings)
         values ($1, 'core', true, '{}'),
                ($1, 'service_request', true, '{"auto_close_days":3}'),
                ($1, 'visitor', true, '{}'),
                ($1, 'housekeeping', true, '{}')`,
        [societyId],
      );
      for (const name of [
        'admin',
        'admin2',
        'resident',
        'family',
        'outsider',
      ] as const) {
        memberships[name] = (
          await client.query<{ id: string }>(
            `insert into public.memberships (society_id, user_id, roles, status)
             values ($1, $2, ARRAY[$3]::text[], 'active') returning id`,
            [
              societyId,
              users[name],
              name === 'admin' || name === 'admin2' ? 'admin' : 'resident',
            ],
          )
        ).rows[0]!.id;
      }
      unitId = (
        await client.query<{ id: string }>(
          `insert into public.units (society_id, number, created_by, updated_by)
           values ($1, 'R-101', $2, $2) returning id`,
          [societyId, users.admin],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.unit_occupants
           (society_id, unit_id, membership_id, relationship, is_primary, is_approver, status, created_by)
         values ($1, $2, $3, 'owner', true, true, 'active', $5),
                ($1, $2, $4, 'family', false, false, 'active', $5)`,
        [
          societyId,
          unitId,
          memberships.resident,
          memberships.family,
          users.admin,
        ],
      );
      categoryId = (
        await client.query<{ id: string }>(
          `select id from public.service_request_categories
           where society_id = $1 and name = 'Plumbing'`,
          [societyId],
        )
      ).rows[0]!.id;
    });
  });

  afterAll(async () => {
    await database?.drop();
  });

  async function createRequest(location: 'unit' | 'common_area' = 'unit') {
    return database.asRole(
      'authenticated',
      { sub: users.resident },
      async (client) => {
        const result = await client.query<{ id: string; updated_at: string }>(
          `select (public.request_create(
             $1, $2, $3, $4, 'Synthetic repair fault', 'high',
             '[]'::jsonb, $5::uuid, 'repair-test'
           )).*`,
          [
            societyId,
            categoryId,
            location,
            location === 'unit' ? unitId : null,
            id(),
          ],
        );
        return result.rows[0]!;
      },
      { commit: true },
    );
  }

  it('binds original participants, exact retries and permissioned privacy', async () => {
    const request = await createRequest();
    const retry = id();
    const repair = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{ id: string; version: number }>(
            `select result->>'id' as id, (result->>'version')::int as version
             from (select public.request_repair_triage(
               $1, $2, 'private', 'Private tap repair',
               null, $3::timestamptz, $4::uuid, 'repair-test'
             ) as result) saved`,
            [societyId, request.id, request.updated_at, retry],
          )
        ).rows[0]!,
      { commit: true },
    );
    const repeated = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select result->>'id' as id
             from (select public.request_repair_triage(
              $1, $2, 'private', 'Private tap repair',
               null, $3::timestamptz, $4::uuid, 'repair-test'
             ) as result) saved`,
            [societyId, request.id, request.updated_at, retry],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    expect(repeated).toBe(repair.id);
    expect(
      await dbError(
        database.asRole('authenticated', { sub: users.admin }, (client) =>
          client.query(
            `select public.request_repair_triage(
             $1, $2, 'private', 'Changed retry payload',
             null, $3::timestamptz, $4::uuid, 'repair-test'
           )`,
            [societyId, request.id, request.updated_at, retry],
          ),
        ),
      ),
    ).toMatchObject({ code: '23505' });

    const participantCount = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{ result: { participants: unknown[] } }>(
            `select public.request_repair_get($1, $2) as result`,
            [societyId, request.id],
          )
        ).rows[0]!.result.participants.length,
    );
    expect(participantCount).toBe(2);

    expect(
      await dbError(
        database.asRole('authenticated', { sub: users.outsider }, (client) =>
          client.query(`select public.request_get($1, $2)`, [
            societyId,
            request.id,
          ]),
        ),
      ),
    ).toMatchObject({ code: 'P0002' });

    expect(
      await dbError(
        database.asRole('authenticated', { sub: users.admin }, (client) =>
          client.query(
            `select public.request_repair_revise_estimate(
             $1, $2, 'private', 'Tap and valve', 10000, 5000,
             $3::int, $4::uuid, 'repair-test'
           )`,
            [societyId, repair.id, repair.version - 1, id()],
          ),
        ),
      ),
    ).toMatchObject({ code: '23505' });
  });

  it('requires personal consent, preserves promised checks and blocks self-verification', async () => {
    const request = await createRequest('common_area');
    const repair = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{ id: string; version: number }>(
            `select result->>'id' as id, (result->>'version')::int as version
             from (select public.request_repair_triage(
               $1, $2, 'society', 'Shared pipe',
               null, $3::timestamptz, $4::uuid, 'repair-test'
             ) as result) saved`,
            [societyId, request.id, request.updated_at, id()],
          )
        ).rows[0]!,
      { commit: true },
    );
    const planned = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) => {
        const revised = await client.query<{ id: string }>(
          `select (public.request_repair_revise_estimate(
             $1, $2, 'society', 'Replace the shared pipe', 20000, 10000,
             $3::int, $4::uuid, 'repair-test'
           )->>'id') as id`,
          [societyId, repair.id, repair.version, id()],
        );
        const savedVersion = (
          await client.query<{ result: { version: number } }>(
            `select public.request_repair_get($1, $2) as result`,
            [societyId, request.id],
          )
        ).rows[0]!.result.version;
        const result = await client.query<{ result: { version: number } }>(
          `select public.request_repair_plan_stages(
             $1, $2,
             '[{"title":"Expose pipe","checkpointRequired":true,"finalRequired":false},
               {"title":"Cover pipe","checkpointRequired":true,"finalRequired":true}]'::jsonb,
             $3::int, $4::uuid, 'repair-test'
           ) as result`,
          [societyId, repair.id, savedVersion, id()],
        );
        return {
          estimateId: revised.rows[0]!.id,
          version: result.rows[0]!.result.version,
        };
      },
      { commit: true },
    );
    const stageId = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{
            result: { stages: { id: string }[] };
          }>(`select public.request_repair_get($1, $2) as result`, [
            societyId,
            request.id,
          ])
        ).rows[0]!.result.stages[0]!.id,
    );
    const attempt = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.request_repair_submit_stage(
               $1, $2, 'Pipe repaired; cover remains open', null,
               $3::int, $4::uuid, 'repair-test'
             ) as id`,
            [societyId, stageId, planned.version, id()],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    const afterSubmit = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{ result: { version: number } }>(
            `select public.request_repair_get($1, $2) as result`,
            [societyId, request.id],
          )
        ).rows[0]!.result.version,
    );
    expect(
      await dbError(
        database.asRole('authenticated', { sub: users.admin }, (client) =>
          client.query(
            `select public.request_repair_check_stage(
               $1, $2, 'pass', null, $3::int, $4::uuid, 'repair-test'
             )`,
            [societyId, attempt, afterSubmit, id()],
          ),
        ),
      ),
    ).toMatchObject({ code: '42501' });
    const checked = await database.asRole(
      'authenticated',
      { sub: users.admin2 },
      async (client) =>
        (
          await client.query<{ result: { result: string } }>(
            `select public.request_repair_check_stage(
               $1, $2, 'pass', null, $3::int, $4::uuid, 'repair-test'
             ) as result`,
            [societyId, attempt, afterSubmit, id()],
          )
        ).rows[0]!.result,
      { commit: true },
    );
    expect(checked).toMatchObject({ result: 'pass' });
  });

  it('requires family permission plus an adult declaration and locks repair stock returns', async () => {
    const request = await createRequest();
    const triage = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{ result: { id: string; version: number } }>(
            `select public.request_repair_triage(
               $1, $2, 'private', 'Family tap work', null,
               $3::timestamptz, $4::uuid, 'repair-test'
             ) as result`,
            [societyId, request.id, request.updated_at, id()],
          )
        ).rows[0]!.result,
      { commit: true },
    );
    const familyParticipant = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{
            result: { participants: { id: string; relationship: string }[] };
          }>(`select public.request_repair_get($1, $2) as result`, [
            societyId,
            request.id,
          ])
        ).rows[0]!.result.participants.find(
          ({ relationship }) => relationship === 'family',
        )!.id,
    );
    const estimate = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{ result: { id: string } }>(
            `select public.request_repair_revise_estimate(
               $1, $2, 'private', 'Replace the family tap', 2000, 1000,
               $3::int, $4::uuid, 'repair-test'
             ) as result`,
            [societyId, triage.id, triage.version, id()],
          )
        ).rows[0]!.result,
      { commit: true },
    );
    const versionAfterEstimate = triage.version + 1;
    const familyFailure = await dbError(
      database.asRole('authenticated', { sub: users.family }, (client) =>
        client.query(
          `select public.request_repair_answer_estimate(
               $1, $2, $3, 'accepted', null, true, $4::int, 1,
               $5::uuid, 'repair-test'
             )`,
          [societyId, triage.id, estimate.id, versionAfterEstimate, id()],
        ),
      ),
    );
    expect(familyFailure).toMatchObject({ code: '42501' });
    await database.asRole(
      'authenticated',
      { sub: users.resident },
      (client) =>
        client.query(
          `select public.request_repair_family_permission(
             $1, $2, $3, true, $4::int, $5::uuid, 'repair-test'
           )`,
          [societyId, triage.id, familyParticipant, versionAfterEstimate, id()],
        ),
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: users.family },
      (client) =>
        client.query(
          `select public.request_repair_answer_estimate(
             $1, $2, $3, 'accepted', null, true, $4::int, 1,
             $5::uuid, 'repair-test'
           )`,
          [societyId, triage.id, estimate.id, versionAfterEstimate + 1, id()],
        ),
      { commit: true },
    );

    const itemId = await database.asSuperuser(async (client) => {
      const item = (
        await client.query<{ id: string }>(
          `insert into public.housekeeping_items
             (society_id, name, unit_of_measure, category, created_by, updated_by)
           values ($1, 'Repair tape', 'roll', 'consumables', $2, $2)
           returning id`,
          [societyId, users.admin],
        )
      ).rows[0]!.id;
      await client.query(
        `insert into public.housekeeping_transactions
           (society_id, item_id, kind, quantity, effective_date, created_by,
            client_request_id)
         values ($1, $2, 'in', 5, '2026-12-01', $3, $4)`,
        [societyId, item, users.admin, id()],
      );
      return item;
    });
    const stockRequest = await createRequest('common_area');
    const stockRepair = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{ result: { id: string; version: number } }>(
            `select public.request_repair_triage(
               $1, $2, 'society', 'Society repair stock', null,
               $3::timestamptz, $4::uuid, 'repair-test'
             ) as result`,
            [societyId, stockRequest.id, stockRequest.updated_at, id()],
          )
        ).rows[0]!.result,
      { commit: true },
    );
    const issue = await database.asRole(
      'authenticated',
      { sub: users.admin },
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select public.request_repair_stock_record(
               $1, $2, $3, 'out', 3, '2026-12-02', null, 'Issued for repair',
               null, null, $4::int, $5::uuid, 'repair-test'
             ) as id`,
            [societyId, stockRepair.id, itemId, stockRepair.version, id()],
          )
        ).rows[0]!.id,
      { commit: true },
    );
    await database.asRole(
      'authenticated',
      { sub: users.admin },
      (client) =>
        client.query(
          `select public.request_repair_stock_record(
             $1, $2, $3, 'in', 1, '2026-12-03', null, 'Unused return',
             null, $4::uuid, $5::int, $6::uuid, 'repair-test'
           )`,
          [
            societyId,
            stockRepair.id,
            itemId,
            issue,
            stockRepair.version + 1,
            id(),
          ],
        ),
      { commit: true },
    );
    expect(
      await dbError(
        database.asRole('authenticated', { sub: users.admin }, (client) =>
          client.query(
            `select public.request_repair_stock_record(
               $1, $2, $3, 'in', 3, '2026-12-03', null, 'Excess return',
               null, $4::uuid, $5::int, $6::uuid, 'repair-test'
             )`,
            [
              societyId,
              stockRepair.id,
              itemId,
              issue,
              stockRepair.version + 2,
              id(),
            ],
          ),
        ),
      ),
    ).toMatchObject({ code: '23514' });
  });
});
