// Real-PostgreSQL test harness: each test file gets its own freshly migrated, disposable database.
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';

/*
 * INTEGRATION_DATABASE_URL is a superuser URL for a DISPOSABLE PostgreSQL server
 * on this machine. Remote hosts are refused, so testdb, demo and live can never be
 * targeted. Requests run the way PostgREST runs them: a transaction that switches
 * to the API role and sets the verified JWT claims for that request.
 */
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SUPPORT = join(ROOT, 'tests', 'integration', 'support');
const MIGRATIONS = join(ROOT, 'supabase', 'migrations');
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function loadAdminUrl(): URL | undefined {
  const value = process.env.INTEGRATION_DATABASE_URL;
  if (!value) {
    if (process.env.CI) {
      throw new Error('INTEGRATION_DATABASE_URL must be set in CI.');
    }
    return undefined;
  }
  if (!URL.canParse(value)) {
    throw new Error('INTEGRATION_DATABASE_URL is not a valid URL.');
  }
  const url = new URL(value);
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(
      'INTEGRATION_DATABASE_URL must point to a disposable PostgreSQL server on this machine.',
    );
  }
  return url;
}

const adminUrl = loadAdminUrl();
export const hasDatabase = adminUrl !== undefined;

export type ApiRole = 'anon' | 'authenticated' | 'service_role';
export interface Claims {
  sub?: string;
  email?: string;
  role?: string;
  ref?: string;
  session_id?: string;
  aal?: string;
}

function connectionString(user: string, database: string): string {
  if (!adminUrl) {
    throw new Error('INTEGRATION_DATABASE_URL is not set.');
  }
  const url = new URL(adminUrl);
  url.username = user;
  url.password = '';
  url.pathname = `/${database}`;
  return url.toString();
}

async function withClient<T>(
  user: string,
  database: string,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({
    connectionString: connectionString(user, database),
    options: '-c timezone=UTC',
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function inTransaction<T>(
  client: Client,
  fn: () => Promise<T>,
  commit: boolean,
): Promise<T> {
  await client.query('begin');
  try {
    const result = await fn();
    await client.query(commit ? 'commit' : 'rollback');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}

export interface TestDatabase {
  readonly name: string;
  /** Superuser connection (fixtures, catalog inspection). Committed. */
  asSuperuser<T>(fn: (client: Client) => Promise<T>): Promise<T>;
  /** The migration role, as used by the Supabase CLI. Committed. */
  asDeployment<T>(fn: (client: Client) => Promise<T>): Promise<T>;
  /** One API request. Rolled back unless `commit` is true. */
  asRole<T>(
    role: ApiRole,
    claims: Claims | null,
    fn: (client: Client) => Promise<T>,
    options?: { commit?: boolean },
  ): Promise<T>;
  drop(): Promise<void>;
}

// Cluster roles are created on first use, so database creation is serialised
// across parallel test files with an advisory lock. Migrations are replayed
// once into a template per migration set; each test database is a quick copy,
// so queueing for the lock stays short even on a busy machine.
const CREATION_LOCK = 727_101;

export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith('.sql'))
    .sort();
}

async function provisionDatabase(
  name: string,
  throughMigration?: string,
): Promise<void> {
  const files = migrationFiles();
  const count =
    throughMigration === undefined
      ? files.length
      : files.findIndex((file) => file.startsWith(`${throughMigration}_`)) + 1;
  if (count === 0 && throughMigration !== undefined) {
    throw new Error(`Migration baseline ${throughMigration} was not found.`);
  }

  const stub = readFileSync(join(SUPPORT, 'supabase-stub.sql'), 'utf8');
  const migrations = files
    .slice(0, count)
    .map((file) => readFileSync(join(MIGRATIONS, file), 'utf8'));
  // Keyed by content so a long-lived server never reuses a stale schema.
  const hash = createHash('sha256').update(stub);
  for (const sql of migrations) {
    hash.update('\0').update(sql);
  }
  const template = `homeish_it_tpl_${hash.digest('hex').slice(0, 16)}`;

  await withClient('supabase_admin', 'postgres', async (lockClient) => {
    await lockClient.query('select pg_advisory_lock($1)', [CREATION_LOCK]);
    try {
      await lockClient.query(readFileSync(join(SUPPORT, 'roles.sql'), 'utf8'));
      const existing = await lockClient.query<{ ready: boolean }>(
        'select datistemplate as ready from pg_database where datname = $1',
        [template],
      );
      if (existing.rows[0]?.ready !== true) {
        // A template left unmarked by an interrupted run is incomplete.
        await lockClient.query(
          `drop database if exists ${template} with (force)`,
        );
        await lockClient.query(`create database ${template} owner postgres`);
        await withClient('supabase_admin', template, (client) =>
          client.query(stub),
        );
        await withClient('postgres', template, async (client) => {
          for (const sql of migrations) {
            await inTransaction(client, () => client.query(sql), true);
          }
        });
        await lockClient.query(
          `alter database ${template} with is_template true`,
        );
      }
      await lockClient.query(
        `create database ${name} template ${template} owner postgres`,
      );
    } finally {
      await lockClient.query('select pg_advisory_unlock($1)', [CREATION_LOCK]);
    }
  });
}

export async function createTestDatabase(options?: {
  throughMigration?: string;
}): Promise<TestDatabase> {
  const name = `homeish_it_${randomBytes(4).toString('hex')}`;
  await provisionDatabase(name, options?.throughMigration);
  return {
    name,
    asSuperuser: (fn) => withClient('supabase_admin', name, fn),
    asDeployment: (fn) => withClient('postgres', name, fn),
    asRole: (role, claims, fn, options = {}) =>
      withClient('supabase_admin', name, (client) =>
        inTransaction(
          client,
          async () => {
            await client.query(`set local role ${role}`);
            await client.query(
              "select set_config('request.jwt.claims', $1, true)",
              [JSON.stringify({ role, ...claims })],
            );
            await client.query(
              "select set_config('request.jwt.claim.role', $1, true)",
              [role],
            );
            return fn(client);
          },
          options.commit === true,
        ),
      ),
    drop: () =>
      withClient('supabase_admin', 'postgres', async (client) => {
        await client.query(`drop database if exists ${name} with (force)`);
      }),
  };
}

export interface CapturedError {
  message: string;
  code: string | undefined;
  detail: string | undefined;
}

// Resolves with the database error, or fails the test if the call succeeds.
export async function dbError(
  action: Promise<unknown>,
): Promise<CapturedError> {
  try {
    await action;
  } catch (error) {
    const failure = error as {
      message?: string;
      code?: string;
      detail?: string;
    };
    return {
      message: failure.message ?? '',
      code: failure.code,
      detail: failure.detail,
    };
  }
  throw new Error('Expected the database to reject the operation.');
}

export async function newAuthUser(
  client: Client,
  email?: string,
): Promise<string> {
  const id = (
    await client.query<{ id: string }>('select gen_random_uuid() as id')
  ).rows[0]?.id;
  if (!id) {
    throw new Error('Could not generate an identifier.');
  }
  await client.query('insert into auth.users (id, email) values ($1, $2)', [
    id,
    email ?? `${id}@example.test`,
  ]);
  return id;
}
