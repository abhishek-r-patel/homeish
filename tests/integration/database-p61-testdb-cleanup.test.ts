// Verify the one-time P61 testdb cleanup is target-guarded and rollback-safe.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

interface CleanupInventory {
  alreadyCompleted: boolean;
  authAccountCount: number;
  completedRequestTrace: string | null;
  deletionFingerprint: string;
  demoSocietyCount: number;
  developerCount: number;
  developerFingerprint: string;
  developerNames: string[];
  invalidDeveloperCount: number;
  nonDeveloperAccountCount: number;
  societyCount: number;
  societyFingerprint: string;
  societyNames: string[];
  storageFingerprint: string;
  storageFileCount: number;
  tenantFingerprint: string;
  tenantTableFingerprints: Record<string, string>;
  tenantTableCounts: Record<string, number>;
}

async function setupCleanupFixture(
  database: Awaited<ReturnType<typeof createTestDatabase>>,
) {
  return database.asSuperuser(async (client) => {
    const developerId = await newAuthUser(
      client,
      'cleanup-developer@example.test',
    );
    await client.query(
      `update auth.users
       set email_confirmed_at = now()
       where id = $1`,
      [developerId],
    );
    await client.query(
      `update public.profiles
       set full_name = 'Cleanup Developer',
           status = 'active'
       where id = $1`,
      [developerId],
    );
    await client.query('insert into public.developers (user_id) values ($1)', [
      developerId,
    ]);
    const ownerId = await newAuthUser(client, 'cleanup-owner@example.test');
    await newAuthUser(client, 'orphan@demo.homeish.invalid');
    await client.query(
      `insert into public.profiles (id, email, full_name)
       values ($1, $2, 'Cleanup Owner')`,
      [ownerId, 'cleanup-owner@example.test'],
    );
    const societyId = (
      await client.query<{ id: string }>(
        `insert into public.societies (name, status, created_by)
         values ('Old Beta Society', 'active', $1)
         returning id`,
        [ownerId],
      )
    ).rows[0]!.id;
    await client.query(
      `insert into public.audit_logs
         (society_id, actor_id, action, entity_type, entity_id)
       values
           ($1, $2, 'tenant.synthetic', 'society', 'old-society'),
         (null, $3, 'platform.synthetic', 'platform', 'settings')`,
      [societyId, ownerId, developerId],
    );
    await client.query(
      `update public.platform_website_settings
       set contact_email = 'cleanup-platform@example.test',
           updated_by = $1`,
      [developerId],
    );
    await client.query(
      `update public.workspace_quick_action_defaults
       set action_keys = ARRAY['visitor.preapprove'],
           updated_by = $1
       where society_id is null and role = 'resident'`,
      [developerId],
    );
    await client.query(
      `insert into private.email_daily_quota
         (quota_date, sent_count, alerted_at)
       values ('2026-12-20', 7, now())`,
    );
    await client.query(
      `insert into storage.buckets (id, name)
       values ('cleanup-files', 'cleanup-files')
       on conflict (id) do nothing`,
    );
    await client.query(
      `insert into storage.objects (bucket_id, name, owner, metadata)
       values (
         'cleanup-files',
         $1 || '/old-proof.pdf',
         $2,
         '{"size": 12, "mimetype": "application/pdf"}'::jsonb
       )`,
      [societyId, ownerId],
    );
    const developerSession = (
      await client.query<{ id: string }>(
        'insert into auth.sessions (user_id) values ($1) returning id',
        [developerId],
      )
    ).rows[0]!.id;
    const ownerSession = (
      await client.query<{ id: string }>(
        'insert into auth.sessions (user_id) values ($1) returning id',
        [ownerId],
      )
    ).rows[0]!.id;
    return { developerId, developerSession, ownerId, ownerSession, societyId };
  });
}

async function inventory(
  database: Awaited<ReturnType<typeof createTestDatabase>>,
) {
  const result = await database.asRole(
    'service_role',
    { role: 'service_role', ref: 'oqyagsabodaueghtrocv' },
    (client) =>
      client.query<{ result: CleanupInventory }>(
        'select public.demo_testdb_cleanup_inventory($1) as result',
        ['oqyagsabodaueghtrocv'],
      ),
  );
  return result.rows[0]!.result;
}

describe.skipIf(!hasDatabase)('database P61 one-time testdb cleanup', () => {
  it('preserves developers and platform state while clearing tenant data and logins', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await setupCleanupFixture(database);
      const functionDefinition = await database.asSuperuser((client) =>
        client.query<{ definition: string }>(`
          select pg_get_functiondef(
            'public.demo_testdb_cleanup_apply(text,integer,text,integer,text,text,text,text,text)'::regprocedure
          ) as definition
        `),
      );
      expect(functionDefinition.rows[0]?.definition).toContain(
        'version = version + 1\n  WHERE society_id IS NOT NULL;',
      );
      expect(functionDefinition.rows[0]?.definition).toContain(
        'DELETE FROM public.societies WHERE id IS NOT NULL;',
      );
      expect(functionDefinition.rows[0]?.definition).toContain(
        'DELETE FROM public.auth_code_challenges WHERE email_key IS NOT NULL;',
      );
      expect(functionDefinition.rows[0]?.definition).toContain(
        'DELETE FROM public.rate_limits WHERE key IS NOT NULL;',
      );
      const before = await inventory(database);
      expect(before).toMatchObject({
        alreadyCompleted: false,
        demoSocietyCount: 0,
        developerCount: 1,
        invalidDeveloperCount: 0,
        societyCount: 1,
        storageFileCount: 1,
      });

      const cleanup = await database.asRole(
        'service_role',
        { role: 'service_role', ref: 'oqyagsabodaueghtrocv' },
        (client) =>
          client.query(
            'select public.demo_testdb_cleanup_apply($1, $2, $3, $4, $5, $6, $7, $8, $9)',
            [
              'oqyagsabodaueghtrocv',
              before.societyCount,
              before.societyFingerprint,
              before.developerCount,
              before.developerFingerprint,
              before.tenantFingerprint,
              before.storageFingerprint,
              before.deletionFingerprint,
              'p61-testdb-cleanup-success',
            ],
          ),
        { commit: true },
      );
      expect(cleanup.rowCount).toBe(1);

      const after = await database.asSuperuser(async (client) =>
        client.query<{
          authAccounts: number;
          completedRuns: number;
          developerRows: number;
          developerSessions: number;
          globalAudit: number;
          ownerProfiles: number;
          ownerSessions: number;
          platformEmail: string;
          platformQuickActions: number;
          quotaRows: number;
          queuedFiles: number;
          societies: number;
          storageObjects: number;
          tenantAudit: number;
        }>(
          `select
             (select count(*) from auth.users)::integer as "authAccounts",
             (select count(*) from private.demo_initial_cleanup_run)::integer
               as "completedRuns",
             (select count(*) from public.developers)::integer
               as "developerRows",
             (select count(*) from auth.sessions where id = $1)::integer
               as "developerSessions",
             (select count(*) from public.audit_logs
               where action = 'platform.synthetic')::integer as "globalAudit",
             (select count(*) from public.profiles where id = $2)::integer
               as "ownerProfiles",
             (select count(*) from auth.sessions where id = $3)::integer
               as "ownerSessions",
             (select contact_email::text
               from public.platform_website_settings
               where id = 1) as "platformEmail",
             (select count(*) from public.workspace_quick_action_defaults
               where society_id is null and role = 'resident')::integer
               as "platformQuickActions",
             (select count(*) from private.email_daily_quota)::integer
               as "quotaRows",
             (select count(*) from private.demo_reset_file_cleanup)::integer
               as "queuedFiles",
             (select count(*) from public.societies)::integer as societies,
             (select count(*) from storage.objects)::integer
               as "storageObjects",
             (select count(*) from public.audit_logs
               where action = 'tenant.synthetic')::integer as "tenantAudit"`,
          [fixture.developerSession, fixture.ownerId, fixture.ownerSession],
        ),
      );
      expect(after.rows[0]).toEqual({
        authAccounts: 1,
        completedRuns: 1,
        developerRows: 1,
        developerSessions: 1,
        globalAudit: 1,
        ownerProfiles: 0,
        ownerSessions: 0,
        platformEmail: 'cleanup-platform@example.test',
        platformQuickActions: 1,
        quotaRows: 1,
        queuedFiles: 1,
        societies: 0,
        storageObjects: 1,
        tenantAudit: 0,
      });

      const second = await dbError(
        database.asRole(
          'service_role',
          { role: 'service_role', ref: 'oqyagsabodaueghtrocv' },
          (client) =>
            client.query(
              'select public.demo_testdb_cleanup_apply($1, $2, $3, $4, $5, $6, $7, $8, $9)',
              [
                'oqyagsabodaueghtrocv',
                before.societyCount,
                before.societyFingerprint,
                before.developerCount,
                before.developerFingerprint,
                before.tenantFingerprint,
                before.storageFingerprint,
                before.deletionFingerprint,
                'p61-testdb-cleanup-repeat',
              ],
            ),
          { commit: true },
        ),
      );
      expect(second.code).toBe('55000');
    } finally {
      await database.drop();
    }
  });

  it('rolls back everything when the reviewed inventory fingerprint changes', async () => {
    const database = await createTestDatabase();
    try {
      await setupCleanupFixture(database);
      const before = await inventory(database);
      const failure = await dbError(
        database.asRole(
          'service_role',
          { role: 'service_role', ref: 'oqyagsabodaueghtrocv' },
          (client) =>
            client.query(
              'select public.demo_testdb_cleanup_apply($1, $2, $3, $4, $5, $6, $7, $8, $9)',
              [
                'oqyagsabodaueghtrocv',
                before.societyCount,
                '00000000000000000000000000000000',
                before.developerCount,
                before.developerFingerprint,
                before.tenantFingerprint,
                before.storageFingerprint,
                before.deletionFingerprint,
                'p61-testdb-cleanup-drift',
              ],
            ),
          { commit: true },
        ),
      );
      expect(failure.code).toBe('55000');
      expect(await inventory(database)).toMatchObject({
        alreadyCompleted: false,
        authAccountCount: 3,
        societyCount: 1,
        storageFileCount: 1,
      });
      const queue = await database.asSuperuser((client) =>
        client.query(
          'select count(*)::integer as count from private.demo_reset_file_cleanup',
        ),
      );
      expect(queue.rows[0]?.count).toBe(0);
    } finally {
      await database.drop();
    }
  });

  it('denies anonymous access and rejects the live project marker', async () => {
    const database = await createTestDatabase();
    try {
      await setupCleanupFixture(database);
      const before = await inventory(database);
      const roleFailure = await dbError(
        database.asRole('authenticated', { role: 'authenticated' }, (client) =>
          client.query('select public.demo_testdb_cleanup_inventory($1)', [
            'oqyagsabodaueghtrocv',
          ]),
        ),
      );
      expect(roleFailure.code).toBe('42501');

      const claimFailure = await dbError(
        database.asRole(
          'service_role',
          { role: 'service_role', ref: 'yhwadldjeyirkgbmoctb' },
          (client) =>
            client.query('select public.demo_testdb_cleanup_inventory($1)', [
              'oqyagsabodaueghtrocv',
            ]),
        ),
      );
      expect(claimFailure.code).toBe('42501');

      const projectFailure = await dbError(
        database.asRole(
          'service_role',
          { role: 'service_role', ref: 'oqyagsabodaueghtrocv' },
          (client) =>
            client.query(
              'select public.demo_testdb_cleanup_apply($1, $2, $3, $4, $5, $6, $7, $8, $9)',
              [
                'yhwadldjeyirkgbmoctb',
                before.societyCount,
                before.societyFingerprint,
                before.developerCount,
                before.developerFingerprint,
                before.tenantFingerprint,
                before.storageFingerprint,
                before.deletionFingerprint,
                'p61-testdb-cleanup-live',
              ],
            ),
          { commit: true },
        ),
      );
      expect(projectFailure.code).toBe('42501');
    } finally {
      await database.drop();
    }
  });
});
