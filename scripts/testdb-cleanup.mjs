// Run the one-time, fingerprint-guarded cleanup of homeish-testdb.
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { TESTDB_PROJECT_REF } from './demo-seed.mjs';
import {
  requiredTestdbEnvironment,
  verifyBackupManifest,
  TestdbBackupError,
} from './testdb-backup.mjs';

const MAX_REMOVE_BATCH = 100;

export const USAGE = `Usage: node scripts/with-env.mjs testdb node scripts/testdb-cleanup.mjs <command> [options]

Commands:
  inventory              Print names, counts and fingerprints without writing
  apply                  Apply the one-time database cleanup, then remove queued Storage files
  resume-files           Retry already-queued Storage removal after an interrupted apply

Apply options:
  --backup-manifest <absolute-file>
  --society-count <integer>
  --society-fingerprint <32-lowercase-hex>
  --developer-count <integer>
  --developer-fingerprint <32-lowercase-hex>
  --tenant-fingerprint <32-lowercase-hex>
  --storage-fingerprint <32-lowercase-hex>
  --deletion-fingerprint <32-lowercase-hex>
  --request-trace <text>`;

export class TestdbCleanupError extends Error {}

function integer(value) {
  if (!/^(0|[1-9][0-9]*)$/.test(value ?? '')) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function parseCleanupArgs(args) {
  try {
    const parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        'backup-manifest': { type: 'string' },
        'society-count': { type: 'string' },
        'society-fingerprint': { type: 'string' },
        'developer-count': { type: 'string' },
        'developer-fingerprint': { type: 'string' },
        'tenant-fingerprint': { type: 'string' },
        'storage-fingerprint': { type: 'string' },
        'deletion-fingerprint': { type: 'string' },
        'request-trace': { type: 'string' },
        help: { type: 'boolean', default: false },
      },
      strict: true,
    });
    if (parsed.values.help) {
      return { errors: [], help: true, command: null, values: null };
    }
    if (parsed.positionals.length !== 1) {
      throw new TestdbCleanupError(
        'Choose exactly one command: inventory, apply or resume-files.',
      );
    }
    const command = parsed.positionals[0];
    if (!['inventory', 'apply', 'resume-files'].includes(command)) {
      throw new TestdbCleanupError(
        `Unknown cleanup command "${command}". ${USAGE}`,
      );
    }
    if (
      command !== 'apply' &&
      (parsed.values['backup-manifest'] ||
        parsed.values['society-count'] ||
        parsed.values['society-fingerprint'] ||
        parsed.values['developer-count'] ||
        parsed.values['developer-fingerprint'] ||
        parsed.values['tenant-fingerprint'] ||
        parsed.values['storage-fingerprint'] ||
        parsed.values['deletion-fingerprint'])
    ) {
      throw new TestdbCleanupError(
        `Inventory and file-resume do not accept apply confirmation options.`,
      );
    }
    if (command !== 'apply') {
      return { errors: [], help: false, command, values: {} };
    }
    const requestTrace = parsed.values['request-trace']?.trim() ?? '';
    const values = {
      backupManifest: parsed.values['backup-manifest']?.trim() ?? '',
      developerCount: integer(parsed.values['developer-count']),
      developerFingerprint:
        parsed.values['developer-fingerprint']?.trim() ?? '',
      deletionFingerprint: parsed.values['deletion-fingerprint']?.trim() ?? '',
      requestTrace,
      societyCount: integer(parsed.values['society-count']),
      societyFingerprint: parsed.values['society-fingerprint']?.trim() ?? '',
      storageFingerprint: parsed.values['storage-fingerprint']?.trim() ?? '',
      tenantFingerprint: parsed.values['tenant-fingerprint']?.trim() ?? '',
    };
    const errors = [];
    if (!values.backupManifest) errors.push('--backup-manifest is required.');
    if (values.societyCount === null) {
      errors.push('--society-count must be a non-negative integer.');
    }
    if (!/^[0-9a-f]{32}$/.test(values.societyFingerprint)) {
      errors.push('--society-fingerprint must be 32 lowercase hex characters.');
    }
    if (values.developerCount === null || values.developerCount < 1) {
      errors.push('--developer-count must be at least one.');
    }
    if (!/^[0-9a-f]{32}$/.test(values.developerFingerprint)) {
      errors.push(
        '--developer-fingerprint must be 32 lowercase hex characters.',
      );
    }
    if (!/^[0-9a-f]{32}$/.test(values.tenantFingerprint)) {
      errors.push('--tenant-fingerprint must be 32 lowercase hex characters.');
    }
    if (!/^[0-9a-f]{32}$/.test(values.storageFingerprint)) {
      errors.push('--storage-fingerprint must be 32 lowercase hex characters.');
    }
    if (!/^[0-9a-f]{32}$/.test(values.deletionFingerprint)) {
      errors.push(
        '--deletion-fingerprint must be 32 lowercase hex characters.',
      );
    }
    if (requestTrace.length < 1 || requestTrace.length > 120) {
      errors.push('--request-trace must contain 1-120 characters.');
    }
    return { errors, help: false, command, values };
  } catch (error) {
    return {
      errors: [
        error instanceof Error ? error.message : 'Invalid cleanup arguments.',
      ],
      help: false,
      command: null,
      values: null,
    };
  }
}

function cleanupClient(
  environment = process.env,
  clientFactory = createClient,
) {
  const target = requiredTestdbEnvironment(environment);
  return clientFactory(target.applicationUrl, target.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function readCleanupInventory(client) {
  const { data, error } = await client.rpc('demo_testdb_cleanup_inventory', {
    p_project_ref: TESTDB_PROJECT_REF,
  });
  if (error) {
    throw new TestdbCleanupError(
      'Could not read the testdb cleanup inventory.',
    );
  }
  if (!data || typeof data !== 'object') {
    throw new TestdbCleanupError(
      'The testdb cleanup inventory returned an invalid shape.',
    );
  }
  return data;
}

function assertManifestMatches(manifest, inventory) {
  const saved = manifest.inventory;
  for (const field of [
    'societyCount',
    'societyFingerprint',
    'developerCount',
    'developerFingerprint',
    'storageFileCount',
    'storageFingerprint',
    'deletionFingerprint',
    'tenantTableCounts',
    'tenantTableFingerprints',
    'tenantFingerprint',
  ]) {
    if (JSON.stringify(saved[field]) !== JSON.stringify(inventory[field])) {
      throw new TestdbCleanupError(
        `The live ${field} no longer matches the verified backup. Take a fresh backup.`,
      );
    }
  }
}

function assertConfirmation(values, inventory) {
  if (
    values.societyCount !== inventory.societyCount ||
    values.societyFingerprint !== inventory.societyFingerprint ||
    values.developerCount !== inventory.developerCount ||
    values.developerFingerprint !== inventory.developerFingerprint ||
    values.tenantFingerprint !== inventory.tenantFingerprint ||
    values.storageFingerprint !== inventory.storageFingerprint ||
    values.deletionFingerprint !== inventory.deletionFingerprint
  ) {
    throw new TestdbCleanupError(
      'The cleanup confirmation does not match the current testdb inventory.',
    );
  }
  if (
    inventory.alreadyCompleted ||
    inventory.demoSocietyCount !== 0 ||
    inventory.invalidDeveloperCount !== 0
  ) {
    throw new TestdbCleanupError(
      'Cleanup is unavailable: it already ran, a demo exists, or a developer account is invalid.',
    );
  }
}

async function removePendingFiles(client) {
  const { data, error } = await client.rpc('demo_file_cleanup_pending');
  if (error) {
    throw new TestdbCleanupError(
      'Could not read the durable Storage cleanup queue.',
    );
  }
  const pending = Array.isArray(data) ? data : [];
  const batches = new Map();
  for (const item of pending) {
    if (
      !item ||
      typeof item.batchId !== 'string' ||
      typeof item.bucket !== 'string' ||
      typeof item.path !== 'string'
    ) {
      throw new TestdbCleanupError(
        'The durable Storage cleanup queue returned an invalid item.',
      );
    }
    const key = `${item.batchId}\0${item.bucket}`;
    const entries = batches.get(key) ?? {
      batchId: item.batchId,
      bucket: item.bucket,
      paths: [],
    };
    entries.paths.push(item.path);
    batches.set(key, entries);
  }
  const completedBatches = new Set();
  for (const entry of batches.values()) {
    for (let index = 0; index < entry.paths.length; index += MAX_REMOVE_BATCH) {
      const paths = entry.paths.slice(index, index + MAX_REMOVE_BATCH);
      const { error: removeError } = await client.storage
        .from(entry.bucket)
        .remove(paths);
      if (removeError) {
        throw new TestdbCleanupError(
          `Storage cleanup failed for batch "${entry.batchId}"; retry with resume-files.`,
        );
      }
    }
    completedBatches.add(entry.batchId);
  }
  for (const batchId of completedBatches) {
    const { error: completeError } = await client.rpc(
      'demo_file_cleanup_complete',
      { p_batch_id: batchId },
    );
    if (completeError) {
      throw new TestdbCleanupError(
        `Storage batch "${batchId}" was removed but could not be closed.`,
      );
    }
  }
  return pending.length;
}

function assertCleanInventory(inventory) {
  const tenantRowsRemain = Object.values(
    inventory.tenantTableCounts ?? {},
  ).some((count) => Number(count) !== 0);
  if (
    inventory.societyCount !== 0 ||
    inventory.authAccountCount !== inventory.developerCount ||
    inventory.nonDeveloperAccountCount !== 0 ||
    inventory.storageFileCount !== 0 ||
    tenantRowsRemain
  ) {
    throw new TestdbCleanupError(
      'Cleanup did not reach the expected empty-tenant state.',
    );
  }
}

async function assertLiveStorageMatches(client, manifest) {
  for (const entry of manifest.storage) {
    const { data, error } = await client.storage
      .from(entry.bucket)
      .download(entry.path);
    if (error || !data) {
      throw new TestdbCleanupError(
        `A backed-up Storage object from bucket "${entry.bucket}" is no longer readable.`,
      );
    }
    const digest = createHash('sha256')
      .update(new Uint8Array(await data.arrayBuffer()))
      .digest('hex');
    if (digest !== entry.sha256) {
      throw new TestdbCleanupError(
        `A Storage object changed after the verified backup. Take a fresh backup.`,
      );
    }
  }
}

export async function runTestdbCleanupWithClient({
  command,
  values = {},
  client,
  verifyManifest = verifyBackupManifest,
}) {
  if (command === 'inventory') {
    return readCleanupInventory(client);
  }
  if (command === 'resume-files') {
    const inventory = await readCleanupInventory(client);
    if (!inventory.alreadyCompleted) {
      throw new TestdbCleanupError(
        'resume-files is only available after the database cleanup committed.',
      );
    }
    const removed = await removePendingFiles(client);
    const after = await readCleanupInventory(client);
    assertCleanInventory(after);
    return { removed, inventory: after };
  }
  const manifest = await verifyManifest(values.backupManifest);
  const inventory = await readCleanupInventory(client);
  assertManifestMatches(manifest, inventory);
  assertConfirmation(values, inventory);
  await assertLiveStorageMatches(client, manifest);
  let result;
  const { data, error } = await client.rpc('demo_testdb_cleanup_apply', {
    p_project_ref: TESTDB_PROJECT_REF,
    p_expected_society_count: values.societyCount,
    p_expected_society_fingerprint: values.societyFingerprint,
    p_expected_developer_count: values.developerCount,
    p_expected_developer_fingerprint: values.developerFingerprint,
    p_expected_tenant_fingerprint: values.tenantFingerprint,
    p_expected_storage_fingerprint: values.storageFingerprint,
    p_expected_deletion_fingerprint: values.deletionFingerprint,
    p_request_trace: values.requestTrace,
  });
  result = data;
  if (error) {
    const committed = await readCleanupInventory(client);
    if (
      !committed.alreadyCompleted ||
      committed.completedRequestTrace !== values.requestTrace
    ) {
      throw new TestdbCleanupError(
        'The guarded database cleanup failed and no matching run committed; verify the inventory before retrying.',
      );
    }
    result = committed.completedResult;
  }
  const removed = await removePendingFiles(client);
  const after = await readCleanupInventory(client);
  assertCleanInventory(after);
  return { result, removed, inventory: after };
}

export async function runTestdbCleanup({
  command,
  values = {},
  environment = process.env,
  clientFactory = createClient,
  verifyManifest = verifyBackupManifest,
}) {
  return runTestdbCleanupWithClient({
    command,
    values,
    client: cleanupClient(environment, clientFactory),
    verifyManifest,
  });
}

function printInventory(inventory) {
  console.log('Target: homeish-testdb');
  console.log(
    `Already completed: ${inventory.alreadyCompleted ? 'yes' : 'no'}`,
  );
  console.log(
    `Societies (${inventory.societyCount}): ${(inventory.societyNames ?? []).join(', ') || 'none'}`,
  );
  console.log(
    `Developers kept (${inventory.developerCount}): ${(inventory.developerNames ?? []).join(', ') || 'none'}`,
  );
  console.log(`Demo societies: ${inventory.demoSocietyCount}`);
  console.log(`Invalid developer rows: ${inventory.invalidDeveloperCount}`);
  console.log(`All Auth accounts: ${inventory.authAccountCount}`);
  console.log(`Accounts to remove: ${inventory.nonDeveloperAccountCount}`);
  console.log(`Storage objects: ${inventory.storageFileCount}`);
  console.log(`Society fingerprint: ${inventory.societyFingerprint}`);
  console.log(`Developer fingerprint: ${inventory.developerFingerprint}`);
  console.log(`Tenant fingerprint: ${inventory.tenantFingerprint}`);
  console.log(`Storage fingerprint: ${inventory.storageFingerprint}`);
  console.log(`Deletion fingerprint: ${inventory.deletionFingerprint}`);
  console.log(
    `Tenant table counts: ${JSON.stringify(inventory.tenantTableCounts)}`,
  );
}

async function main() {
  const parsed = parseCleanupArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(USAGE);
    return;
  }
  if (parsed.errors.length || !parsed.command) {
    throw new TestdbCleanupError(parsed.errors.join('\n'));
  }
  const result = await runTestdbCleanup({
    command: parsed.command,
    values: parsed.values,
  });
  if (parsed.command === 'inventory') {
    printInventory(result);
    return;
  }
  console.log(
    parsed.command === 'resume-files'
      ? `Resumed and removed ${result.removed} queued Storage object(s).`
      : `Completed database cleanup and removed ${result.removed} queued Storage object(s).`,
  );
  printInventory(result.inventory);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    await main();
  } catch (error) {
    const message =
      error instanceof TestdbCleanupError || error instanceof TestdbBackupError
        ? error.message
        : 'The testdb cleanup failed.';
    console.error(message);
    process.exitCode = 1;
  }
}
