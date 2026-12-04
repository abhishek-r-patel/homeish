// Check the target, path and confirmation guards for P61 testdb preparation.
import { describe, expect, it } from 'vitest';
import { join, resolve } from 'node:path';
import {
  externalBackupDirectory,
  parseBackupArgs,
  requiredTestdbEnvironment,
} from '../../scripts/testdb-backup.mjs';
import {
  parseCleanupArgs,
  runTestdbCleanupWithClient,
} from '../../scripts/testdb-cleanup.mjs';

const TESTDB_ENVIRONMENT = {
  NODE_ENV: 'test',
  NEXT_PUBLIC_SUPABASE_URL: 'https://oqyagsabodaueghtrocv.supabase.co',
  SUPABASE_DB_URL:
    'postgresql://postgres.oqyagsabodaueghtrocv:example@aws-1-ap-south-1.pooler.supabase.com:5432/postgres',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role',
} satisfies NodeJS.ProcessEnv;

describe('P61 testdb preparation guards', () => {
  it('requires the exact testdb API, database and service-role profile', () => {
    expect(requiredTestdbEnvironment(TESTDB_ENVIRONMENT)).toMatchObject({
      applicationUrl: 'https://oqyagsabodaueghtrocv.supabase.co',
    });
    expect(() =>
      requiredTestdbEnvironment({
        ...TESTDB_ENVIRONMENT,
        NEXT_PUBLIC_SUPABASE_URL: 'https://yhwadldjeyirkgbmoctb.supabase.co',
      }),
    ).toThrow(/never a demo seed target/i);
    expect(() =>
      requiredTestdbEnvironment({
        ...TESTDB_ENVIRONMENT,
        NEXT_PUBLIC_SUPABASE_URL:
          'https://oqyagsabodaueghtrocv.supabase.co.attacker.invalid',
      }),
    ).toThrow(/unknown supabase target/i);
    expect(() =>
      requiredTestdbEnvironment({
        ...TESTDB_ENVIRONMENT,
        SUPABASE_DB_URL:
          'postgresql://postgres.yhwadldjeyirkgbmoctb:example@aws-1-ap-south-1.pooler.supabase.com:5432/postgres',
      }),
    ).toThrow(/expected testdb/i);
  });

  it('requires a new absolute backup path outside the repository', () => {
    const repository = resolve('repository-root-for-test');
    const outside = resolve(repository, '..', 'homeish-testdb-backup');
    expect(parseBackupArgs([]).errors).toEqual(['--output is required.']);
    expect(() =>
      externalBackupDirectory('relative-backup', repository),
    ).toThrow(/absolute path outside/i);
    expect(externalBackupDirectory(outside, repository)).toBe(outside);
    expect(() =>
      externalBackupDirectory(join(repository, 'backup'), repository),
    ).toThrow(/outside/i);
  });

  it('requires bounded fingerprints and a verified backup for apply', () => {
    expect(parseCleanupArgs(['apply']).errors).toEqual(
      expect.arrayContaining([
        '--backup-manifest is required.',
        '--society-count must be a non-negative integer.',
      ]),
    );
    expect(
      parseCleanupArgs([
        'apply',
        '--backup-manifest',
        'C:\\backup\\manifest.json',
        '--society-count',
        '2',
        '--society-fingerprint',
        '0123456789abcdef0123456789abcdef',
        '--developer-count',
        '1',
        '--developer-fingerprint',
        'abcdef0123456789abcdef0123456789',
        '--tenant-fingerprint',
        '11111111111111111111111111111111',
        '--storage-fingerprint',
        '22222222222222222222222222222222',
        '--deletion-fingerprint',
        '33333333333333333333333333333333',
        '--request-trace',
        'p61-cleanup',
      ]),
    ).toMatchObject({ command: 'apply', errors: [] });
  });

  it('stops before cleanup when the verified backup differs from live state', async () => {
    const inventory = {
      alreadyCompleted: false,
      authAccountCount: 2,
      demoSocietyCount: 0,
      developerCount: 1,
      developerFingerprint: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      developerNames: ['Developer'],
      invalidDeveloperCount: 0,
      nonDeveloperAccountCount: 1,
      societyCount: 1,
      societyFingerprint: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      societyNames: ['Society'],
      deletionFingerprint: 'ffffffffffffffffffffffffffffffff',
      storageFileCount: 0,
      storageFingerprint: 'cccccccccccccccccccccccccccccccc',
      tenantTableCounts: { memberships: 1 },
      tenantTableFingerprints: {
        memberships: 'dddddddddddddddddddddddddddddddd',
      },
      tenantFingerprint: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
    };
    const applied: string[] = [];
    const client = {
      rpc: async (name: string) => {
        if (name === 'demo_testdb_cleanup_inventory') {
          return { data: inventory, error: null };
        }
        applied.push(name);
        return { data: null, error: null };
      },
    };
    await expect(
      runTestdbCleanupWithClient({
        command: 'apply',
        values: {
          backupManifest: 'C:\\backup\\manifest.json',
          societyCount: 1,
          societyFingerprint: inventory.societyFingerprint,
          developerCount: 1,
          developerFingerprint: inventory.developerFingerprint,
          storageFingerprint: inventory.storageFingerprint,
          deletionFingerprint: inventory.deletionFingerprint,
          tenantFingerprint: inventory.tenantFingerprint,
          requestTrace: 'p61-cleanup',
        },
        client,
        verifyManifest: async () => ({
          inventory: {
            ...inventory,
            societyFingerprint: 'cccccccccccccccccccccccccccccccc',
          },
        }),
      }),
    ).rejects.toThrow(/live .* no longer matches/i);
    expect(applied).toEqual([]);
  });

  it('continues a matching committed cleanup after a lost RPC response', async () => {
    const before = {
      alreadyCompleted: false,
      authAccountCount: 2,
      completedRequestTrace: null,
      completedResult: null,
      deletionFingerprint: 'ffffffffffffffffffffffffffffffff',
      demoSocietyCount: 0,
      developerCount: 1,
      developerFingerprint: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      invalidDeveloperCount: 0,
      nonDeveloperAccountCount: 1,
      societyCount: 1,
      societyFingerprint: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      storageFileCount: 0,
      storageFingerprint: 'cccccccccccccccccccccccccccccccc',
      tenantFingerprint: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
      tenantTableCounts: { memberships: 1 },
      tenantTableFingerprints: {
        memberships: 'dddddddddddddddddddddddddddddddd',
      },
    };
    const committed = {
      ...before,
      alreadyCompleted: true,
      authAccountCount: 1,
      completedRequestTrace: 'p61-cleanup-lost-response',
      completedResult: {
        accountCount: 1,
        requestTrace: 'p61-cleanup-lost-response',
        result: 'pending_file_cleanup',
      },
      nonDeveloperAccountCount: 0,
      societyCount: 0,
      storageFileCount: 0,
      tenantTableCounts: { memberships: 0 },
      tenantTableFingerprints: {
        memberships: '00000000000000000000000000000000',
      },
    };
    let inventoryReads = 0;
    const client = {
      rpc: async (name: string) => {
        if (name === 'demo_testdb_cleanup_inventory') {
          inventoryReads += 1;
          return {
            data: inventoryReads === 1 ? before : committed,
            error: null,
          };
        }
        if (name === 'demo_testdb_cleanup_apply') {
          return { data: null, error: { message: 'connection lost' } };
        }
        if (name === 'demo_file_cleanup_pending') {
          return { data: [], error: null };
        }
        throw new Error(`Unexpected RPC ${name}`);
      },
      storage: { from: () => ({}) },
    };
    const result = await runTestdbCleanupWithClient({
      command: 'apply',
      values: {
        backupManifest: 'C:\\backup\\manifest.json',
        societyCount: before.societyCount,
        societyFingerprint: before.societyFingerprint,
        developerCount: before.developerCount,
        developerFingerprint: before.developerFingerprint,
        tenantFingerprint: before.tenantFingerprint,
        storageFingerprint: before.storageFingerprint,
        deletionFingerprint: before.deletionFingerprint,
        requestTrace: 'p61-cleanup-lost-response',
      },
      client,
      verifyManifest: async () => ({
        inventory: before,
        storage: [],
      }),
    });
    expect(result.result).toEqual(committed.completedResult);
    expect(result.removed).toBe(0);
    expect(inventoryReads).toBe(3);
  });
});
