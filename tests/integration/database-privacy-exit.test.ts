// Verify storage holds, private reviewer isolation and seven-day society-copy releases.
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
  'secondAdmin',
  'committee',
  'resident',
  'otherResident',
  'foreignAdmin',
] as const;
type Actor = (typeof ACTORS)[number];

describe.skipIf(!hasDatabase)('privacy and exit database contracts', () => {
  let database: TestDatabase;
  const users = new Map<Actor, string>();
  const memberships = new Map<Actor, string>();
  let society = '';
  let foreignSociety = '';
  let staffAttendance = '';
  let secondStaffAttendance = '';
  let activeHold = '';

  const user = (actor: Actor) => {
    const id = users.get(actor);
    if (!id) throw new Error(`Missing ${actor}.`);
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

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.asSuperuser(async (client) => {
      for (const actor of ACTORS) {
        const id = await newAuthUser(
          client,
          `privacy-${actor.toLowerCase()}@example.test`,
        );
        users.set(actor, id);
        await client.query(
          `insert into public.profiles(id,email,full_name)
           values($1,$2,$3)
           on conflict(id) do update set full_name=excluded.full_name`,
          [id, `privacy-${actor.toLowerCase()}@example.test`, actor],
        );
      }
      society = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Privacy A',$1) returning id`,
          [user('admin')],
        )
      ).rows[0]!.id;
      foreignSociety = (
        await client.query<{ id: string }>(
          `insert into public.societies(name,created_by) values('Privacy B',$1) returning id`,
          [user('foreignAdmin')],
        )
      ).rows[0]!.id;
      for (const actor of ACTORS) {
        const role =
          actor === 'admin' ||
          actor === 'secondAdmin' ||
          actor === 'foreignAdmin'
            ? 'admin'
            : actor === 'committee'
              ? 'committee'
              : 'resident';
        memberships.set(
          actor,
          (
            await client.query<{ id: string }>(
              `insert into public.memberships(society_id,user_id,roles,status)
               values($1,$2,array[$3]::text[],'active') returning id`,
              [
                actor === 'foreignAdmin' ? foreignSociety : society,
                user(actor),
                role,
              ],
            )
          ).rows[0]!.id,
        );
      }
      await client.query(
        `insert into public.module_configs(society_id,module_key,enabled,settings)
         values($1,'core',true,'{}'),($2,'core',true,'{}')`,
        [society, foreignSociety],
      );
      const unitId = (
        await client.query<{ id: string }>(
          `insert into public.units(society_id,number,created_by)
           values($1,'A-101',$2) returning id`,
          [society, user('admin')],
        )
      ).rows[0]!.id;
      const guard = (
        await client.query<{ id: string }>(
          `insert into public.guard_roster(
             society_id,name,created_by,updated_by
           ) values($1,'Synthetic guard',$2,$2) returning id`,
          [society, user('admin')],
        )
      ).rows[0]!.id;
      const staff = (
        await client.query<{ id: string }>(
          `insert into public.staff_members(
             society_id,staff_type,full_name,phone,job_role,created_by
           ) values($1,'society','Synthetic worker','+910000000000','Cleaner',$2) returning id`,
          [society, user('admin')],
        )
      ).rows[0]!.id;
      staffAttendance = (
        await client.query<{ id: string }>(
          `insert into public.staff_attendance(
             society_id,staff_id,unit_id,checked_in_at,checked_in_by,
             check_in_guard_id,checked_out_at,checked_out_by,check_out_guard_id
           ) values(
             $1,$2,$3,current_timestamp - interval '400 days',$4,$5,
             current_timestamp - interval '399 days',$4,$5
           )
           returning id`,
          [society, staff, unitId, user('admin'), guard],
        )
      ).rows[0]!.id;
      secondStaffAttendance = (
        await client.query<{ id: string }>(
          `insert into public.staff_attendance(
             society_id,staff_id,unit_id,checked_in_at,checked_in_by,
             check_in_guard_id,checked_out_at,checked_out_by,check_out_guard_id
           ) values(
             $1,$2,$3,current_timestamp - interval '390 days',$4,$5,
             current_timestamp - interval '389 days',$4,$5
           )
           returning id`,
          [society, staff, unitId, user('admin'), guard],
        )
      ).rows[0]!.id;
    });
  });

  afterAll(async () => {
    await database?.drop();
  });

  it('keeps storage and privacy tables private and foreign societies out', async () => {
    for (const table of [
      'storage_capacity_reviews',
      'storage_capacity_threshold_events',
      'society_storage_snapshots',
      'preservation_holds',
      'privacy_cases',
      'privacy_case_events',
      'privacy_case_nominations',
      'exit_requests',
      'exit_items',
      'exit_releases',
      'exit_receipts',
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
      (await dbError(call('foreignAdmin', 'preservation_holds_get', [society])))
        .code,
    ).toBe('42501');
  });

  it('protects one eligible staff row while ordinary retention still runs', async () => {
    const ends = new Date();
    ends.setUTCDate(ends.getUTCDate() + 30);
    const hold = (await call('admin', 'preservation_hold_create', [
      society,
      'staff_attendance',
      staffAttendance,
      'Temporary evidence hold for a documented dispute.',
      ends.toISOString().slice(0, 10),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    activeHold = hold;
    expect(hold).toBeTruthy();
    const retentionOn = await database.asSuperuser(
      async (client) =>
        (
          await client.query<{ value: string }>(
            'select private.preservation_today($1)::text as value',
            [society],
          )
        ).rows[0]!.value,
    );
    const result = (
      await database.asRole(
        'service_role',
        {},
        (client) =>
          client.query<{ value: unknown }>(
            'select public.staff_retention_run($1,$2) as value',
            [retentionOn, crypto.randomUUID()],
          ),
        { commit: true },
      )
    ).rows[0]!.value as { staffAttendanceDeleted: number };
    expect(result.staffAttendanceDeleted).toBe(1);
  });

  it('serializes same-record holds and permits only one reasoned extension', async () => {
    secondStaffAttendance = await database.asSuperuser(async (client) => {
      return (
        await client.query<{ id: string }>(
          `insert into public.staff_attendance(
             society_id,staff_id,unit_id,checked_in_at,checked_in_by,
             check_in_guard_id,checked_out_at,checked_out_by,check_out_guard_id
           )
           select society_id,staff_id,unit_id,current_timestamp - interval '380 days',
             checked_in_by,check_in_guard_id,current_timestamp - interval '379 days',
             checked_out_by,check_out_guard_id
           from public.staff_attendance
           where id=$1
           returning id`,
          [staffAttendance],
        )
      ).rows[0]!.id;
    });
    const ends = new Date();
    ends.setUTCDate(ends.getUTCDate() + 30);
    const attempts = await Promise.allSettled([
      call('admin', 'preservation_hold_create', [
        society,
        'staff_attendance',
        secondStaffAttendance,
        'First reasoned evidence hold.',
        ends.toISOString().slice(0, 10),
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]),
      call('secondAdmin', 'preservation_hold_create', [
        society,
        'staff_attendance',
        secondStaffAttendance,
        'Concurrent duplicate evidence hold.',
        ends.toISOString().slice(0, 10),
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]),
    ]);
    expect(
      attempts.filter(({ status }) => status === 'fulfilled'),
    ).toHaveLength(1);
    const rejectedHold = attempts.find(
      (attempt): attempt is PromiseRejectedResult =>
        attempt.status === 'rejected',
    );
    expect((rejectedHold?.reason as { code?: string }).code).toBe('22023');

    const extendedEnd = new Date();
    extendedEnd.setUTCDate(extendedEnd.getUTCDate() + 60);
    const extensions = await Promise.allSettled([
      call('admin', 'preservation_hold_extend', [
        society,
        activeHold,
        extendedEnd.toISOString().slice(0, 10),
        'One documented extension for the disputed record.',
        1,
        'privacy-hold-extension',
      ]),
      call('secondAdmin', 'preservation_hold_extend', [
        society,
        activeHold,
        extendedEnd.toISOString().slice(0, 10),
        'Concurrent extension is stale.',
        1,
        crypto.randomUUID(),
      ]),
    ]);
    expect(
      extensions.filter(({ status }) => status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      (
        await dbError(
          call('admin', 'preservation_hold_extend', [
            society,
            activeHold,
            extendedEnd.toISOString().slice(0, 10),
            'A second extension is not allowed.',
            2,
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('22023');
  });

  it('records one event for each storage capacity crossing', async () => {
    await database.asSuperuser(async (client) => {
      await client.query(
        `insert into public.storage_capacity_reviews(
           capacity_bytes,reviewed_on,created_by,request_id
         ) values(100000000,current_date,$1,'privacy-capacity-crossing')`,
        [user('admin')],
      );
      await client.query(
        `insert into storage.buckets(id,name) values('document-files','document-files')
         on conflict(id) do nothing`,
      );
      await client.query(
        `insert into storage.objects(bucket_id,name,metadata)
         values('document-files',$1,'{"size":"81000000"}')`,
        [`${society}/copy/capacity-source.bin`],
      );
    });
    const measure = () =>
      database.asRole(
        'service_role',
        {},
        (client) =>
          client.query<{ value: number }>(
            'select public.storage_snapshot_run($1) as value',
            ['2026-12-01'],
          ),
        { commit: true },
      );
    await measure();
    await measure();
    const events = await database.asSuperuser((client) =>
      client.query<{ count: number }>(
        `select count(*)::integer as count
         from public.storage_capacity_threshold_events
         where society_id=$1 and threshold_percent=80`,
        [society],
      ),
    );
    expect(events.rows[0]!.count).toBe(1);
  });

  it('keeps self cases private and lets a Directory nominee act only for that case', async () => {
    const privacyCase = (await call('resident', 'privacy_case_open', [
      society,
      'directory_protection',
      'identity',
      'privacy',
      'Please protect my Directory identity.',
      JSON.stringify({ source: 'directory' }),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    expect(
      (await call('otherResident', 'privacy_cases_get', [society])) as {
        cases: unknown[];
      },
    ).toEqual({ cases: [], nominations: [] });
    await database.asSuperuser((client) =>
      client.query(
        `update public.privacy_cases
         set status='awaiting_nominee'
         where society_id=$1 and id=$2`,
        [society, privacyCase],
      ),
    );
    const nomination = (await call('resident', 'privacy_case_nominate', [
      society,
      privacyCase,
      memberships.get('committee'),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    await call('committee', 'privacy_case_nomination_respond', [
      society,
      nomination,
      true,
      1,
      crypto.randomUUID(),
    ]);
    const reviewerView = (await call('committee', 'privacy_cases_get', [
      society,
    ])) as { cases: { id: string }[] };
    expect(reviewerView.cases.map(({ id }) => id)).toEqual([privacyCase]);
    expect(
      (
        await dbError(
          call('committee', 'privacy_case_decide', [
            society,
            crypto.randomUUID(),
            'approved',
            'Not the nominated case.',
            1,
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('42501');
    await call('committee', 'privacy_case_decide', [
      society,
      privacyCase,
      'approved',
      'Protect the approved identity and keep it private.',
      2,
      crypto.randomUUID(),
    ]);
  });

  it('prepares, releases, revokes and receipts a bounded society copy', async () => {
    const request = (await call('admin', 'exit_request_save', [
      society,
      null,
      'Synthetic incoming officer',
      'Encrypted local destination',
      JSON.stringify({ books: true, documents: true }),
      '2026-12-19',
      'Admin identity and cutoff reconfirmed.',
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    const checksum = 'a'.repeat(64);
    const inventory = (await call('admin', 'exit_inventory_prepare', [
      society,
      request,
      JSON.stringify([
        {
          sourceKind: 'books',
          sourceId: crypto.randomUUID(),
          sourceVersion: '2026-12-19-v1',
          sourceName: 'Society books',
          bucket: 'document-files',
          objectPath: `${society}/copy/books.csv`,
          byteCount: 10,
          checksum,
          inclusionState: 'ready',
          exclusionReason: null,
          clientRequestId: crypto.randomUUID(),
        },
      ]),
      crypto.randomUUID(),
    ])) as { missing: number; ready: number };
    expect(inventory).toMatchObject({ missing: 0, ready: 1 });
    const residentRequests = (await call('resident', 'exit_requests_get', [
      society,
    ])) as { id: string; membership_id: string | null }[];
    expect(residentRequests).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: request,
          membership_id: memberships.get('resident'),
        }),
      ]),
    );
    expect(
      await call('resident', 'exit_contact_consent_set', [
        society,
        request,
        memberships.get('resident'),
        true,
        false,
        true,
        false,
        true,
        crypto.randomUUID(),
        crypto.randomUUID(),
      ]),
    ).toBeTruthy();
    expect(
      (await dbError(call('foreignAdmin', 'exit_requests_get', [society])))
        .code,
    ).toBe('42501');
    const stale = (await call('admin', 'exit_inventory_recheck', [
      society,
      request,
      JSON.stringify([
        {
          itemId: (
            (await call('admin', 'exit_inventory_get', [society, request])) as {
              id: string;
            }[]
          )[0]!.id,
          sourceVersion: 'changed-version',
          checksum,
          inclusionState: 'ready',
        },
      ]),
      crypto.randomUUID(),
    ])) as { failures: number; complete: boolean };
    expect(stale).toMatchObject({ failures: 1, complete: false });
    expect(
      (
        await dbError(
          call('admin', 'exit_release_create', [
            society,
            request,
            true,
            crypto.randomUUID(),
          ]),
        )
      ).code,
    ).toBe('40001');
    const savedItem = (
      (await call('admin', 'exit_inventory_get', [society, request])) as {
        source_kind: string;
        source_id: string;
        source_version: string;
        source_name: string;
        bucket: string;
        object_path: string;
        byte_count: string;
        checksum: string;
      }[]
    )[0]!;
    await call('admin', 'exit_inventory_prepare', [
      society,
      request,
      JSON.stringify([
        {
          sourceKind: savedItem.source_kind,
          sourceId: savedItem.source_id,
          sourceVersion: savedItem.source_version,
          sourceName: savedItem.source_name,
          bucket: savedItem.bucket,
          objectPath: savedItem.object_path,
          byteCount: Number(savedItem.byte_count),
          checksum: savedItem.checksum,
          inclusionState: 'ready',
          exclusionReason: null,
          clientRequestId: crypto.randomUUID(),
        },
      ]),
      crypto.randomUUID(),
    ]);
    const release = (await call('admin', 'exit_release_create', [
      society,
      request,
      true,
      crypto.randomUUID(),
    ])) as string;
    expect(
      (await call('admin', 'exit_releases_list', [society])) as {
        id: string;
        has_receipt: boolean;
      }[],
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: release, has_receipt: false }),
      ]),
    );
    const currentVersion = (
      (await call('admin', 'exit_requests_get', [society])) as {
        id: string;
        version: number;
      }[]
    ).find(({ id }) => id === request)!.version;
    await call('secondAdmin', 'exit_request_custodian_replace', [
      society,
      request,
      'Second admin identity and authority reconfirmed.',
      currentVersion,
      'Primary custodian is unavailable; prior live copies are invalid.',
      crypto.randomUUID(),
    ]);
    expect(
      (await call('secondAdmin', 'exit_releases_list', [society])) as {
        id: string;
        status: string;
      }[],
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: release, status: 'revoked' }),
      ]),
    );
    await call('secondAdmin', 'exit_inventory_prepare', [
      society,
      request,
      JSON.stringify([
        {
          sourceKind: 'books',
          sourceId: crypto.randomUUID(),
          sourceVersion: '2026-12-19-v2',
          sourceName: 'Society books after custodian replacement',
          bucket: 'document-files',
          objectPath: `${society}/copy/books-v2.csv`,
          byteCount: 10,
          checksum,
          inclusionState: 'ready',
          exclusionReason: null,
          clientRequestId: crypto.randomUUID(),
        },
      ]),
      crypto.randomUUID(),
    ]);
    const replacementRelease = (await call(
      'secondAdmin',
      'exit_release_create',
      [society, request, true, crypto.randomUUID()],
    )) as string;
    const receiptRequest = 'privacy-exit-receipt';
    const receipt = (await call('secondAdmin', 'exit_receipt_record', [
      society,
      replacementRelease,
      'verified',
      2,
      'All approved parts verified locally.',
      receiptRequest,
    ])) as string;
    expect(receipt).toBeTruthy();
    expect(
      await call('secondAdmin', 'exit_receipt_record', [
        society,
        replacementRelease,
        'verified',
        2,
        'All approved parts verified locally.',
        receiptRequest,
      ]),
    ).toBe(receipt);
  });

  it('partitions private copies by count and source bytes', async () => {
    const request = (await call('admin', 'exit_request_save', [
      society,
      null,
      'Synthetic bounded copy',
      'Encrypted local destination',
      JSON.stringify({ documents: true }),
      '2026-12-19',
      'Admin identity reconfirmed.',
      null,
      crypto.randomUUID(),
      crypto.randomUUID(),
    ])) as string;
    const checksum = 'b'.repeat(64);
    const items = Array.from({ length: 26 }, (_, index) => ({
      sourceKind: 'document',
      sourceId: crypto.randomUUID(),
      sourceVersion: `v${index + 1}`,
      sourceName: `Document ${String(index + 1).padStart(2, '0')}`,
      bucket: 'document-files',
      objectPath: `${society}/copy/document-${index + 1}.pdf`,
      byteCount: index < 2 ? 13_000_000 : 10,
      checksum,
      inclusionState: 'ready',
      exclusionReason: null,
      clientRequestId: crypto.randomUUID(),
    }));
    await call('admin', 'exit_inventory_prepare', [
      society,
      request,
      JSON.stringify(items),
      crypto.randomUUID(),
    ]);
    const release = (await call('admin', 'exit_release_create', [
      society,
      request,
      true,
      crypto.randomUUID(),
    ])) as string;
    const details = (await call('admin', 'exit_release_get', [
      society,
      release,
    ])) as {
      part_count: number;
      manifest: { partNumber: number; byteCount: string }[];
    };
    expect(details.part_count).toBe(2);
    expect(
      details.manifest.filter(({ partNumber }) => partNumber === 1),
    ).toHaveLength(1);
    expect(
      details.manifest.filter(({ partNumber }) => partNumber === 2),
    ).toHaveLength(25);
  });
});
