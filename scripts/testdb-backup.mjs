// Create a recoverable, target-checked backup of homeish-testdb outside the repository.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { TESTDB_PROJECT_REF, describeSeedTarget } from './demo-seed.mjs';
import { testdbSessionUrl } from './fresh-install.mjs';

const ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const MAX_BUCKET_PAGE = 1000;

export const USAGE = `Usage: node scripts/with-env.mjs testdb node scripts/testdb-backup.mjs --output <absolute-external-directory>`;

export class TestdbBackupError extends Error {}

export function parseBackupArgs(args) {
  try {
    const parsed = parseArgs({
      args,
      options: {
        output: { type: 'string' },
        help: { type: 'boolean', default: false },
      },
      strict: true,
    });
    if (parsed.values.help) return { errors: [], help: true, output: null };
    const output = parsed.values.output?.trim() ?? '';
    return {
      errors: output ? [] : ['--output is required.'],
      help: false,
      output: output || null,
    };
  } catch (error) {
    return { errors: [error.message], help: false, output: null };
  }
}

export function requiredTestdbEnvironment(environment = process.env) {
  const applicationTarget = describeSeedTarget(
    environment.NEXT_PUBLIC_SUPABASE_URL,
  );
  if (applicationTarget.kind !== 'testdb') {
    throw new TestdbBackupError(
      'The application profile must point to homeish-testdb.',
    );
  }
  if (!environment.SUPABASE_SERVICE_ROLE_KEY) {
    throw new TestdbBackupError('SUPABASE_SERVICE_ROLE_KEY is not set.');
  }
  const databaseUrl = testdbSessionUrl(environment.SUPABASE_DB_URL ?? '');
  const projectRef = applicationTarget.url.hostname.split('.')[0];
  if (
    projectRef !== TESTDB_PROJECT_REF ||
    databaseUrl.username !== `postgres.${TESTDB_PROJECT_REF}`
  ) {
    throw new TestdbBackupError(
      'The application and database profiles do not match homeish-testdb.',
    );
  }
  return {
    applicationUrl: applicationTarget.url.origin,
    databaseUrl,
    serviceRoleKey: environment.SUPABASE_SERVICE_ROLE_KEY,
  };
}

export function externalBackupDirectory(output, root = ROOT) {
  if (!output || !isAbsolute(output)) {
    throw new TestdbBackupError(
      'The backup output must be an absolute path outside the repository.',
    );
  }
  const resolved = resolve(output);
  const fromRoot = relative(resolve(root), resolved);
  if (
    fromRoot === '' ||
    (!fromRoot.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) &&
      fromRoot !== '..' &&
      !isAbsolute(fromRoot))
  ) {
    throw new TestdbBackupError(
      'The backup output must be outside the Homeish repository.',
    );
  }
  return resolved;
}

function run(command, args, environment = process.env) {
  return new Promise((resolveCommand, reject) => {
    const child = spawn(command, args, {
      env: environment,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stdout.on('data', () => {});
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 5000) stderr = stderr.slice(-5000);
    });
    child.on('error', (error) => {
      reject(
        new TestdbBackupError(`Could not start ${command}: ${error.message}`),
      );
    });
    child.on('close', (code) => {
      if (code === 0) {
        resolveCommand();
        return;
      }
      reject(
        new TestdbBackupError(
          `${command} failed without changing the test database (exit ${code}).`,
        ),
      );
    });
  });
}

async function sha256File(path) {
  return createHash('sha256')
    .update(await readFile(path))
    .digest('hex');
}

function storageDestination(bucket, path) {
  const key = createHash('sha256')
    .update(`${bucket}\0${path}`, 'utf8')
    .digest('hex');
  return join('storage', key);
}

async function listBucketObjects(client, bucket, prefix = '') {
  const objects = [];
  for (let offset = 0; ; offset += MAX_BUCKET_PAGE) {
    const { data, error } = await client.storage.from(bucket).list(prefix, {
      limit: MAX_BUCKET_PAGE,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error) {
      throw new TestdbBackupError(
        `Could not list Storage bucket "${bucket}" at the approved prefix.`,
      );
    }
    for (const entry of data ?? []) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null || entry.metadata === null) {
        objects.push(...(await listBucketObjects(client, bucket, path)));
      } else {
        objects.push(path);
      }
    }
    if (!data || data.length < MAX_BUCKET_PAGE) break;
  }
  return objects;
}

export async function backupStorage(client, output) {
  const { data: buckets, error } = await client.storage.listBuckets();
  if (error) {
    throw new TestdbBackupError(
      'Could not list homeish-testdb Storage buckets.',
    );
  }
  const storageEntries = [];
  await mkdir(join(output, 'storage'), { recursive: false });
  for (const bucket of buckets ?? []) {
    for (const path of await listBucketObjects(client, bucket.name)) {
      const { data, error: downloadError } = await client.storage
        .from(bucket.name)
        .download(path);
      if (downloadError || !data) {
        throw new TestdbBackupError(
          `Could not download a Storage object from bucket "${bucket.name}".`,
        );
      }
      const relativeFile = storageDestination(bucket.name, path);
      const destination = join(output, relativeFile);
      await writeFile(destination, new Uint8Array(await data.arrayBuffer()), {
        flag: 'wx',
        mode: 0o600,
      });
      const details = await stat(destination);
      storageEntries.push({
        bucket: bucket.name,
        path,
        file: relativeFile,
        size: details.size,
        sha256: await sha256File(destination),
      });
    }
  }
  return storageEntries;
}

async function dumpDatabase(output, databaseUrl, rootCertificate) {
  const databaseFile = join(output, 'database.dump');
  const commandEnvironment = {
    ...process.env,
    PGPASSWORD: decodeURIComponent(databaseUrl.password),
    PGSSLMODE: 'verify-full',
    ...(rootCertificate ? { PGSSLROOTCERT: rootCertificate } : {}),
  };
  const version = await new Promise((resolveVersion, reject) => {
    const child = spawn('pg_dump', ['--version'], {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolveVersion(stdout.trim()) : reject(new Error('failed')),
    );
  }).catch(() => {
    throw new TestdbBackupError(
      'PostgreSQL 17 pg_dump was not found on this machine.',
    );
  });
  if (!/^pg_dump \(PostgreSQL\) 17\./.test(version)) {
    throw new TestdbBackupError(
      `Expected PostgreSQL 17 tools; found ${version}.`,
    );
  }

  await run(
    'pg_dump',
    [
      '--format=custom',
      '--compress=9',
      '--no-owner',
      '--no-acl',
      '--host',
      databaseUrl.hostname,
      '--port',
      databaseUrl.port || '5432',
      '--username',
      databaseUrl.username,
      '--dbname',
      databaseUrl.pathname.slice(1),
      '--file',
      databaseFile,
    ],
    commandEnvironment,
  );
  await run('pg_restore', ['--list', databaseFile]);
  const details = await stat(databaseFile);
  return {
    file: 'database.dump',
    size: details.size,
    sha256: await sha256File(databaseFile),
  };
}

export async function verifyBackupManifest(manifestPath) {
  const absolute = resolve(manifestPath);
  const manifest = JSON.parse(await readFile(absolute, 'utf8'));
  const backupRoot = resolve(absolute, '..');
  externalBackupDirectory(backupRoot);
  if (
    manifest?.projectRef !== TESTDB_PROJECT_REF ||
    manifest?.database?.file !== 'database.dump' ||
    !Array.isArray(manifest.storage) ||
    !manifest.inventory
  ) {
    throw new TestdbBackupError(
      'The backup manifest is not a complete homeish-testdb manifest.',
    );
  }
  const databaseFile = join(backupRoot, manifest.database.file);
  if (
    (await stat(databaseFile)).size !== manifest.database.size ||
    (await sha256File(databaseFile)) !== manifest.database.sha256
  ) {
    throw new TestdbBackupError(
      'The database backup no longer matches its manifest.',
    );
  }
  await run('pg_restore', ['--list', databaseFile]);
  for (const object of manifest.storage) {
    if (
      typeof object.file !== 'string' ||
      !/^storage[\\/][0-9a-f]{64}$/.test(object.file)
    ) {
      throw new TestdbBackupError(
        'The Storage backup manifest contains an unsafe path.',
      );
    }
    const file = join(backupRoot, object.file);
    const details = await stat(file);
    if (
      details.size !== object.size ||
      (await sha256File(file)) !== object.sha256
    ) {
      throw new TestdbBackupError(
        'A Storage backup file no longer matches its manifest.',
      );
    }
  }
  return manifest;
}

export async function createTestdbBackup({
  output,
  environment = process.env,
  clientFactory = createClient,
}) {
  const target = requiredTestdbEnvironment(environment);
  const directory = externalBackupDirectory(output);
  if (existsSync(directory)) {
    throw new TestdbBackupError(
      'The backup directory must not exist yet and must stay outside the repository.',
    );
  }
  await mkdir(directory, { recursive: false, mode: 0o700 });
  const client = clientFactory(target.applicationUrl, target.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: inventory, error } = await client.rpc(
    'demo_testdb_cleanup_inventory',
    { p_project_ref: TESTDB_PROJECT_REF },
  );
  if (error) {
    throw new TestdbBackupError(
      'The testdb cleanup migration must be installed before inventory and backup.',
    );
  }
  let certificateFile;
  if (environment.SUPABASE_DB_CA_CERT?.trim()) {
    certificateFile = join(directory, 'supabase-root-ca.pem');
    await writeFile(certificateFile, environment.SUPABASE_DB_CA_CERT, {
      mode: 0o600,
      flag: 'wx',
    });
  }
  const database = await dumpDatabase(
    directory,
    target.databaseUrl,
    certificateFile,
  );
  const storage = await backupStorage(client, directory);
  const { data: finalInventory, error: finalInventoryError } = await client.rpc(
    'demo_testdb_cleanup_inventory',
    { p_project_ref: TESTDB_PROJECT_REF },
  );
  if (finalInventoryError) {
    throw new TestdbBackupError(
      'Could not verify the testdb inventory after backup.',
    );
  }
  const inventoryFields = [
    'societyCount',
    'societyFingerprint',
    'developerCount',
    'developerFingerprint',
    'invalidDeveloperCount',
    'storageFileCount',
    'storageFingerprint',
    'deletionFingerprint',
    'tenantTableCounts',
    'tenantTableFingerprints',
    'tenantFingerprint',
  ];
  if (
    storage.length !== finalInventory.storageFileCount ||
    inventoryFields.some(
      (field) =>
        JSON.stringify(inventory[field]) !==
        JSON.stringify(finalInventory[field]),
    )
  ) {
    throw new TestdbBackupError(
      'Testdb changed during backup. Remove this incomplete directory, then retry.',
    );
  }
  const manifest = {
    version: 1,
    projectRef: TESTDB_PROJECT_REF,
    createdAt: new Date().toISOString(),
    database,
    inventory: finalInventory,
    storage,
  };
  const manifestPath = join(directory, 'manifest.json');
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), {
    mode: 0o600,
    flag: 'wx',
  });
  return { directory, manifestPath, manifest };
}

async function main() {
  const parsed = parseBackupArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(USAGE);
    return;
  }
  if (parsed.errors.length || !parsed.output) {
    throw new TestdbBackupError(parsed.errors.join('\n'));
  }
  const result = await createTestdbBackup({ output: parsed.output });
  console.log(`Verified backup: ${result.directory}`);
  console.log(
    `Captured ${result.manifest.inventory.societyCount} societies, ${result.manifest.inventory.authAccountCount} Auth accounts and ${result.manifest.storage.length} Storage objects.`,
  );
  console.log(`Manifest: ${result.manifestPath}`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    await main();
  } catch (error) {
    console.error(
      error instanceof TestdbBackupError
        ? error.message
        : 'The testdb backup failed.',
    );
    process.exitCode = 1;
  }
}
