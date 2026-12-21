// Verify P83 tenant isolation, assigned field work, atomic imports and seasonal review.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
  type TestDatabase,
} from './support/database';

const ACTORS = [
  'admin',
  'committee',
  'guard',
  'supervisor',
  'resident',
  'foreignAdmin',
] as const;
type Actor = (typeof ACTORS)[number];

describe.skipIf(!hasDatabase)('metering resource database contracts', () => {
  let database: TestDatabase;
  const users = new Map<Actor, string>();
  let society = '';
  let foreignSociety = '';

  const user = (actor: Actor) => {
    const id = users.get(actor);
    if (!id) throw new Error(`Missing synthetic ${actor}.`);
    return id;
  };
  const asActor = <T>(actor: Actor, run: (client: Client) => Promise<T>) =>
    database.asRole('authenticated', { sub: user(actor) }, run, {
      commit: true,
    });
  const call = async (actor: Actor, name: string, args: unknown[]) => {
    const placeholders = args.map((_, index) => `$${index + 1}`).join(',');
    const result = await asActor(actor, (client) =>
      client.query<{ value: unknown }>(
        `select public.${name}(${placeholders}) as value`,
        args,
      ),
    );
    return result.rows[0]?.value;
  };
  const saveResource = (
    actor: Actor = 'admin',
    label = 'Main tank',
    targetSociety = society,
  ) =>
    call(actor, 'metering_resource_save', [
      targetSociety,
      null,
      label,
      'Pump room',
      'water',
      'manual',
      'litre',
      '6000',
      'percentage',
      '5',
      null,
      true,
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      for (const actor of ACTORS) {
        const id = await newAuthUser(
          client,
          `metering-resource-${actor.toLowerCase()}@example.test`,
        );
        users.set(actor, id);
        await client.query(
          `insert into public.profiles(id,email,full_name)
           values($1,$2,$3)
           on conflict(id) do update set full_name=excluded.full_name`,
          [id, `metering-resource-${actor.toLowerCase()}@example.test`, actor],
        );
      }
      society = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Resource A',$1) returning id`,
          [user('admin')],
        )
      ).rows[0]!.id;
      foreignSociety = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Resource B',$1) returning id`,
          [user('foreignAdmin')],
        )
      ).rows[0]!.id;
      for (const actor of ACTORS) {
        const role =
          actor === 'admin' || actor === 'foreignAdmin'
            ? 'admin'
            : actor === 'supervisor'
              ? 'hk_supervisor'
              : actor;
        await client.query(
          `insert into public.memberships(society_id,user_id,roles,status)
           values($1,$2,array[$3]::text[],'active')`,
          [
            actor === 'foreignAdmin' ? foreignSociety : society,
            user(actor),
            role,
          ],
        );
      }
      await client.query(
        `insert into public.module_configs(society_id,module_key,enabled,settings)
         values($1,'metering',true,'{}'),($2,'metering',true,'{}')`,
        [society, foreignSociety],
      );
    });
  });

  afterAll(async () => {
    await database?.drop();
  });

  it('keeps operational tables private and denies foreign-society operations', async () => {
    for (const table of [
      'metering_resources',
      'metering_resource_assignments',
      'metering_resource_logs',
      'metering_resource_reviews',
      'metering_resource_imports',
      'metering_resource_comparisons',
      'metering_seasonal_templates',
      'metering_seasonal_checks',
      'metering_findings',
    ]) {
      expect(
        (
          await dbError(
            asActor('admin', (client) =>
              client.query(`select * from public.${table}`),
            ),
          )
        ).code,
      ).toBe('42501');
    }
    expect(
      (await dbError(saveResource('foreignAdmin', 'Foreign main', society)))
        .code,
    ).toBe('42501');
    expect(
      (
        await dbError(
          call('resident', 'metering_resource_registry_get', [society]),
        )
      ).code,
    ).toBe('42501');
    const foreignResource = (await saveResource(
      'foreignAdmin',
      'Foreign main',
      foreignSociety,
    )) as string;
    const registry = (await call(
      'foreignAdmin',
      'metering_resource_registry_get',
      [foreignSociety],
    )) as { resources: { id: string }[] };
    expect(registry.resources.map(({ id }) => id)).toEqual([foreignResource]);
  });

  it('allows only assigned active field workers to submit evidence', async () => {
    const resource = (await saveResource('admin', 'Assigned tank')) as string;
    expect(
      (
        await dbError(
          call('guard', 'metering_resource_log_save', [
            society,
            resource,
            'level',
            'instant',
            '1000',
            new Date().toISOString(),
            null,
            'guard-proof',
            null,
            null,
            null,
            null,
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('42501');
    await call('admin', 'metering_resource_assignment_save', [
      society,
      resource,
      user('guard'),
      'guard',
      true,
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    const originalOccurredAt = new Date(Date.now() - 60_000).toISOString();
    const logId = (await call('guard', 'metering_resource_log_save', [
      society,
      resource,
      'level',
      'instant',
      '1000',
      originalOccurredAt,
      'shift-1',
      'private-evidence-reference',
      null,
      null,
      null,
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    await call('admin', 'metering_resource_log_review', [
      society,
      logId,
      'confirm',
      null,
      0,
      crypto.randomUUID(),
    ]);
    const logs = (await call('committee', 'metering_resource_logs_get', [
      society,
    ])) as { logs: { id: string; status: string }[] };
    expect(logs.logs).toEqual([
      expect.objectContaining({ id: logId, status: 'confirmed' }),
    ]);
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ status: string }>(
            `select status
             from public.metering_resource_comparisons
             where society_id=$1 and resource_id=$2`,
            [society, resource],
          )
          .then((result) => result.rows[0]!.status),
      ),
    ).toBe('unknown');
    const correctionClientId = crypto.randomUUID();
    const correctionArgs = [
      society,
      resource,
      'level',
      'instant',
      '950',
      originalOccurredAt,
      'Corrected shift reading.',
      'corrected-private-evidence',
      null,
      null,
      null,
      logId,
      correctionClientId,
      crypto.randomUUID(),
    ];
    const correctionId = (await call(
      'guard',
      'metering_resource_log_save',
      correctionArgs,
    )) as string;
    expect(
      await call('guard', 'metering_resource_log_save', correctionArgs),
    ).toBe(correctionId);
    const correctionState = await database.asSuperuser((client) =>
      client
        .query<{ id: string; status: string }>(
          `select id,status
           from public.metering_resource_logs
           where id in ($1,$2)
           order by id`,
          [logId, correctionId],
        )
        .then((result) => result.rows),
    );
    expect(correctionState.find(({ id }) => id === logId)?.status).toBe(
      'confirmed',
    );
    expect(correctionState.find(({ id }) => id === correctionId)?.status).toBe(
      'submitted',
    );
    const reviewRequest = crypto.randomUUID();
    await Promise.all([
      call('admin', 'metering_resource_log_review', [
        society,
        correctionId,
        'confirm',
        null,
        0,
        reviewRequest,
      ]),
      call('admin', 'metering_resource_log_review', [
        society,
        correctionId,
        'confirm',
        null,
        0,
        reviewRequest,
      ]),
    ]);
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ status: string }>(
            'select status from public.metering_resource_logs where id=$1',
            [logId],
          )
          .then((result) => result.rows[0]!.status),
      ),
    ).toBe('superseded');
    await call('admin', 'metering_resource_assignment_save', [
      society,
      resource,
      user('guard'),
      'guard',
      false,
      1,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    expect(
      (
        await dbError(
          call('guard', 'metering_resource_log_save', [
            society,
            resource,
            'level',
            'instant',
            '900',
            new Date().toISOString(),
            null,
            'guard-proof-later',
            null,
            null,
            null,
            null,
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('42501');
  });

  it('saves current resource imports once and rolls all rows back on live duplicate', async () => {
    const resource = (await saveResource('admin', 'Import tank')) as string;
    const rows = [
      {
        resourceId: resource,
        entryKind: 'level',
        measurementMode: 'instant',
        quantity: '1000',
        unit: 'litre',
        occurredAt: new Date(Date.now() - 120_000).toISOString(),
        reference: 'import-1',
        evidenceReference: null,
        resetReason: null,
        supplierReference: null,
      },
      {
        resourceId: resource,
        entryKind: 'supply',
        measurementMode: 'interval',
        quantity: '500',
        unit: 'litre',
        occurredAt: new Date(Date.now() - 60_000).toISOString(),
        reference: 'import-2',
        evidenceReference: null,
        resetReason: null,
        supplierReference: null,
      },
    ];
    const requestId = crypto.randomUUID();
    const first = (await call('admin', 'metering_resource_import_confirm', [
      society,
      JSON.stringify(rows),
      new Date().toISOString(),
      requestId,
      crypto.randomUUID(),
    ])) as { import_id: string; committed_count: number };
    const replay = (await call('admin', 'metering_resource_import_confirm', [
      society,
      JSON.stringify(rows),
      '2000-01-01T00:00:00.000Z',
      requestId,
      crypto.randomUUID(),
    ])) as { import_id: string; committed_count: number };
    expect(replay).toEqual(first);
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ status: string }>(
            `select status
             from public.metering_resource_comparisons
             where society_id=$1 and resource_id=$2`,
            [society, resource],
          )
          .then((result) => result.rows[0]!.status),
      ),
    ).toBe('unknown');

    expect(
      (
        await dbError(
          call('admin', 'metering_resource_import_confirm', [
            society,
            JSON.stringify(rows),
            new Date().toISOString(),
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('23505');
  });

  it('notifies once per exact breach transition across direct and corrected readings', async () => {
    const resource = (await saveResource('admin', 'Alert tank')) as string;
    const saveLog = (
      entryKind: string,
      measurementMode: string,
      quantity: string,
      occurredAt: string,
      clientRequestId = crypto.randomUUID(),
      supersedesLogId: string | null = null,
      evidenceReference: string | null = null,
      resetReason: string | null = null,
      requestId = crypto.randomUUID(),
    ) =>
      call('admin', 'metering_resource_log_save', [
        society,
        resource,
        entryKind,
        measurementMode,
        quantity,
        occurredAt,
        null,
        evidenceReference,
        resetReason,
        null,
        null,
        supersedesLogId,
        clientRequestId,
        requestId,
      ]) as Promise<string>;
    const base = Date.now() - 10 * 60_000;
    await saveLog('level', 'instant', '1000', new Date(base).toISOString());
    await saveLog(
      'supply',
      'interval',
      '500',
      new Date(base + 60_000).toISOString(),
    );
    await saveLog(
      'consumption',
      'interval',
      '900',
      new Date(base + 120_000).toISOString(),
    );
    const breachRequestId = crypto.randomUUID();
    await saveLog(
      'level',
      'instant',
      '550',
      new Date(base + 180_000).toISOString(),
      undefined,
      null,
      null,
      null,
      breachRequestId,
    );
    const state = () =>
      database
        .asSuperuser((client) =>
          client
            .query<{ status: string; version: number }>(
              `select status,version
               from public.metering_resource_comparisons
               where society_id=$1 and resource_id=$2`,
              [society, resource],
            )
            .then((result) => result.rows[0]!),
        )
        .then((result) => result);
    const noticeCount = () =>
      database.asSuperuser((client) =>
        client
          .query<{ count: string }>(
            `select count(*)::text as count
             from public.notifications
             where society_id=$1 and entity_id=$2 and type='metering_alert'`,
            [society, resource],
          )
          .then((result) => result.rows[0]!.count),
      );
    expect(await state()).toMatchObject({ status: 'breach' });
    expect(await noticeCount()).toBe('1');
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ request_id: string }>(
            `select request_id
             from public.notifications
             where society_id=$1 and entity_id=$2 and type='metering_alert'
             limit 1`,
            [society, resource],
          )
          .then((result) => result.rows[0]!.request_id),
      ),
    ).toBe(breachRequestId);
    const continuedBreachLog = await saveLog(
      'level',
      'instant',
      '500',
      new Date(base + 240_000).toISOString(),
    );
    expect(await noticeCount()).toBe('1');
    await saveLog(
      'level',
      'instant',
      '600',
      new Date(base + 250_000).toISOString(),
      undefined,
      continuedBreachLog,
    );
    expect(await state()).toMatchObject({ status: 'clear' });
    expect(await noticeCount()).toBe('1');
    const repeatedBreachId = await saveLog(
      'level',
      'instant',
      '550',
      new Date(base + 300_000).toISOString(),
    );
    expect(repeatedBreachId).toEqual(expect.any(String));
    expect(await noticeCount()).toBe('2');
    const exactClient = crypto.randomUUID();
    const repeated = await saveLog(
      'level',
      'instant',
      '525',
      new Date(base + 360_000).toISOString(),
      exactClient,
    );
    expect(
      await saveLog(
        'level',
        'instant',
        '525',
        new Date(base + 360_000).toISOString(),
        exactClient,
      ),
    ).toBe(repeated);
    expect(await noticeCount()).toBe('2');
    const alertId = await database.asSuperuser((client) =>
      client
        .query<{ id: string }>(
          `select id
           from public.notifications
           where society_id=$1 and type='metering_alert'
           order by created_at
           limit 1`,
          [society],
        )
        .then((result) => result.rows[0]!.id),
    );
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ allowed: boolean }>(
            'select public.staff_push_allowed($1) as allowed',
            [alertId],
          )
          .then((result) => result.rows[0]!.allowed),
      ),
    ).toBe(true);
    await database.asSuperuser((client) =>
      client.query(
        `update public.memberships
         set roles=ARRAY['resident']::text[]
         where society_id=$1 and user_id=$2`,
        [society, user('admin')],
      ),
    );
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ allowed: boolean }>(
            'select public.staff_push_allowed($1) as allowed',
            [alertId],
          )
          .then((result) => result.rows[0]!.allowed),
      ),
    ).toBe(false);
    await database.asSuperuser((client) =>
      client.query(
        `update public.memberships
         set roles=ARRAY['admin']::text[]
         where society_id=$1 and user_id=$2`,
        [society, user('admin')],
      ),
    );
    await database.asSuperuser((client) =>
      client.query(
        `update public.module_configs
         set enabled=false
         where society_id=$1 and module_key='metering'`,
        [society],
      ),
    );
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ allowed: boolean }>(
            'select public.staff_push_allowed($1) as allowed',
            [alertId],
          )
          .then((result) => result.rows[0]!.allowed),
      ),
    ).toBe(false);
    await database.asSuperuser((client) =>
      client.query(
        `update public.module_configs
         set enabled=true
         where society_id=$1 and module_key='metering'`,
        [society],
      ),
    );
    await call('admin', 'metering_resource_save', [
      society,
      resource,
      'Alert tank',
      'Pump room',
      'water',
      'manual',
      'litre',
      '6000',
      'manual',
      null,
      null,
      true,
      1,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]);
    expect(await state()).toMatchObject({ status: 'manual' });
    await saveLog(
      'level',
      'instant',
      '100',
      new Date(base + 420_000).toISOString(),
    );
    expect(await noticeCount()).toBe('2');
  });

  it('requires evidence for lower cumulative resets', async () => {
    const resource = (await saveResource('admin', 'Reset meter')) as string;
    const log = (
      quantity: string,
      offset: number,
      evidence: string | null,
      resetReason: string | null,
    ) =>
      call('admin', 'metering_resource_log_save', [
        society,
        resource,
        'level',
        'cumulative',
        quantity,
        new Date(Date.now() - 60_000 + offset * 1_000).toISOString(),
        null,
        evidence,
        resetReason,
        null,
        null,
        null,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]);
    await log('1000', 0, 'baseline-evidence', null);
    expect((await dbError(log('500', 1, null, null))).code).toBe('22023');
    await log('500', 2, 'reset-evidence', 'Replacement meter started at zero.');

    const backdated = (await saveResource(
      'admin',
      'Backdated meter',
    )) as string;
    const cumulative = (quantity: string, occurredAt: string) =>
      call('admin', 'metering_resource_log_save', [
        society,
        backdated,
        'level',
        'cumulative',
        quantity,
        occurredAt,
        null,
        'cumulative-evidence',
        null,
        null,
        null,
        null,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]);
    const now = Date.now();
    await cumulative('100', new Date(now - 180_000).toISOString());
    await cumulative('150', new Date(now - 60_000).toISOString());
    expect(
      (await dbError(cumulative('200', new Date(now - 120_000).toISOString())))
        .code,
    ).toBe('22023');
  });

  it('uses explicit level boundaries for same-timestamp flow records', async () => {
    const resource = (await saveResource('admin', 'Boundary tank')) as string;
    const occurredAt = new Date(Date.now() - 180_000).toISOString();
    for (const [entryKind, quantity, time] of [
      ['level', '1000', occurredAt],
      ['supply', '500', occurredAt],
      ['level', '1500', new Date(Date.now() - 120_000).toISOString()],
    ] as const) {
      await call('admin', 'metering_resource_log_save', [
        society,
        resource,
        entryKind,
        entryKind === 'level' ? 'instant' : 'interval',
        quantity,
        time,
        null,
        null,
        null,
        null,
        null,
        null,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]);
    }
    expect(
      await database.asSuperuser((client) =>
        client
          .query<{ expected_quantity: string }>(
            `select expected_quantity::text
             from public.metering_resource_comparisons
             where society_id=$1 and resource_id=$2`,
            [society, resource],
          )
          .then((result) => result.rows[0]!.expected_quantity),
      ),
    ).toBe('1000.000');
  });

  it('assigns seasonal work, requires evidence and lets only admin close a finding', async () => {
    const template = (await call('admin', 'metering_seasonal_template_save', [
      society,
      null,
      'tank',
      'Tank clean',
      'Check access, level and cleaning evidence.',
      true,
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    const check = (await call('admin', 'metering_seasonal_check_save', [
      society,
      template,
      null,
      user('supervisor'),
      '2099-12-31',
      null,
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(
      (
        await dbError(
          call('supervisor', 'metering_finding_submit', [
            society,
            check,
            'clear',
            'Inspected and clear.',
            null,
            crypto.randomUUID(),
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('22023');
    const finding = (await call('supervisor', 'metering_finding_submit', [
      society,
      check,
      'clear',
      'Inspected and clear.',
      'private-evidence-reference',
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(
      (
        await dbError(
          call('supervisor', 'metering_finding_review', [
            society,
            finding,
            'confirm',
            null,
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('42501');
    await call('admin', 'metering_finding_review', [
      society,
      finding,
      'confirm',
      null,
      crypto.randomUUID(),
    ]);
    const seasonal = (await call('committee', 'metering_seasonal_get', [
      society,
    ])) as { checks: { id: string; status: string }[] };
    expect(seasonal.checks.find(({ id }) => id === check)?.status).toBe(
      'closed',
    );
  });
});
