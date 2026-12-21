// Run the long TestDB demo reset inside one pinned, session-mode PostgreSQL transaction.
import { X509Certificate } from 'node:crypto';
import { Client } from 'pg';

const TESTDB_REF = 'oqyagsabodaueghtrocv';
const SESSION_PORT = 5432;
const CA_PATTERN =
  /^-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----$/;

export class DemoResetPostgresError extends Error {}

export class DemoResetOutcomeUnknownError extends DemoResetPostgresError {}

class CommitOutcomeUnknownError extends Error {
  constructor(result, options) {
    super('The PostgreSQL commit response was not received.', options);
    this.result = result;
  }
}

function databaseErrorCode(error) {
  return /^[0-9A-Z]{5}$/.test(error?.code ?? '')
    ? ` (database error ${error.code})`
    : '';
}

export function testDbResetConnectionOptions(
  apiUrlValue,
  databaseUrlValue,
  caCertificate,
) {
  let apiUrl;
  let databaseUrl;
  try {
    apiUrl = new URL(apiUrlValue);
    databaseUrl = new URL(databaseUrlValue);
  } catch {
    throw new DemoResetPostgresError(
      'The reset requires valid TestDB API and database URLs.',
    );
  }

  if (
    apiUrl.origin !== `https://${TESTDB_REF}.supabase.co` ||
    apiUrl.username ||
    apiUrl.password ||
    apiUrl.pathname !== '/' ||
    apiUrl.search ||
    apiUrl.hash
  ) {
    throw new DemoResetPostgresError(
      'The reset API URL must point to the exact homeish-testdb project.',
    );
  }

  const isDirectTestDb =
    databaseUrl.hostname === `db.${TESTDB_REF}.supabase.co` &&
    databaseUrl.username === 'postgres';
  const isTestDbSessionPooler =
    databaseUrl.hostname.endsWith('.pooler.supabase.com') &&
    databaseUrl.username === `postgres.${TESTDB_REF}`;
  if (
    !['postgres:', 'postgresql:'].includes(databaseUrl.protocol) ||
    (!isDirectTestDb && !isTestDbSessionPooler) ||
    Number(databaseUrl.port || SESSION_PORT) !== SESSION_PORT ||
    databaseUrl.pathname !== '/postgres' ||
    databaseUrl.hash ||
    !databaseUrl.password
  ) {
    throw new DemoResetPostgresError(
      'The reset database URL must point to homeish-testdb using PostgreSQL session mode on port 5432.',
    );
  }

  const sslModes = databaseUrl.searchParams.getAll('sslmode');
  if (
    [...databaseUrl.searchParams.keys()].some(
      (parameter) => parameter !== 'sslmode',
    ) ||
    sslModes.length > 1 ||
    sslModes.some((mode) => mode !== 'verify-full')
  ) {
    throw new DemoResetPostgresError(
      'The reset database URL may include only sslmode=verify-full; other query parameters are not allowed.',
    );
  }

  const certificate = caCertificate?.trim();
  if (!certificate || !CA_PATTERN.test(certificate)) {
    throw new DemoResetPostgresError(
      'A valid homeish-testdb CA certificate is required for the reset.',
    );
  }
  let parsedCertificate;
  try {
    parsedCertificate = new X509Certificate(certificate);
  } catch {
    throw new DemoResetPostgresError(
      'The homeish-testdb CA certificate is invalid.',
    );
  }
  if (
    !parsedCertificate.ca ||
    Date.parse(parsedCertificate.validFrom) > Date.now() ||
    Date.parse(parsedCertificate.validTo) <= Date.now()
  ) {
    throw new DemoResetPostgresError(
      'The homeish-testdb CA certificate must be a currently valid authority.',
    );
  }

  let user;
  let password;
  try {
    user = decodeURIComponent(databaseUrl.username);
    password = decodeURIComponent(databaseUrl.password);
  } catch {
    throw new DemoResetPostgresError(
      'The reset database URL contains invalid credentials.',
    );
  }
  return {
    host: databaseUrl.hostname,
    port: Number(databaseUrl.port || SESSION_PORT),
    user,
    password,
    database: decodeURIComponent(databaseUrl.pathname.slice(1)),
    connectionTimeoutMillis: 10_000,
    ssl: { ca: certificate, rejectUnauthorized: true },
  };
}

export function createTestDbResetClient(apiUrl, databaseUrl, caCertificate) {
  return new Client(
    testDbResetConnectionOptions(apiUrl, databaseUrl, caCertificate),
  );
}

export async function hasCommittedResetWithClient(client, requestTrace) {
  const result = await client.query(
    `SELECT EXISTS (
       SELECT 1 FROM public.audit_logs
       WHERE action = $1 AND request_id = $2
     ) AS committed`,
    ['demo.reset.database', requestTrace],
  );
  const committed = result.rows[0]?.committed;
  if (typeof committed !== 'boolean') {
    throw new DemoResetPostgresError(
      'TestDB returned an invalid reset audit result.',
    );
  }
  return committed;
}

export async function hasCommittedTestDbReset(
  apiUrl,
  databaseUrl,
  caCertificate,
  requestTrace,
) {
  const client = createTestDbResetClient(apiUrl, databaseUrl, caCertificate);
  let committed;
  let operationError;
  try {
    await client.connect();
    committed = await hasCommittedResetWithClient(client, requestTrace);
  } catch (error) {
    operationError = new DemoResetPostgresError(
      'The TestDB reset audit record could not be checked.',
      { cause: error },
    );
  }
  try {
    await client.end();
  } catch (error) {
    operationError ??= new DemoResetPostgresError(
      'The TestDB reset audit connection could not be closed.',
      { cause: error },
    );
  }
  if (operationError) throw operationError;
  return committed;
}

export async function runPreparedResetTransaction(
  client,
  { resetDay, requestTrace, documentBatchId },
) {
  let transactionStarted = false;
  let commitAttempted = false;
  let result;
  try {
    await client.query('BEGIN');
    transactionStarted = true;
    await client.query('SET LOCAL ROLE service_role');
    await client.query("SELECT set_config('statement_timeout', $1, true)", [
      '120s',
    ]);
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ role: 'service_role' }),
    ]);
    await client.query(
      "SELECT set_config('request.jwt.claim.role', $1, true)",
      ['service_role'],
    );
    const applied = await client.query(
      `SELECT public.demo_apply_prepared($1, $2, $3, true) AS result`,
      [resetDay, requestTrace, documentBatchId],
    );
    result = applied.rows[0]?.result;
    if (!result || typeof result !== 'object') {
      throw new DemoResetPostgresError(
        'TestDB returned an invalid reset result.',
      );
    }

    commitAttempted = true;
    await client.query('COMMIT');
    return result;
  } catch (error) {
    if (commitAttempted) {
      throw new CommitOutcomeUnknownError(result, { cause: error });
    }
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        throw new DemoResetOutcomeUnknownError(
          `The reset rollback could not be confirmed for request ${requestTrace}. Do not retry until its outcome is checked.`,
          { cause: rollbackError },
        );
      }
    }
    if (error instanceof DemoResetPostgresError) throw error;
    throw new DemoResetPostgresError(
      `The TestDB reset transaction was rolled back; existing demo data was retained${databaseErrorCode(error)}.`,
      { cause: error },
    );
  }
}

export async function applyPreparedResetWithClient(
  client,
  input,
  documentBatchId,
  isCommitRecorded,
) {
  try {
    return await runPreparedResetTransaction(client, {
      ...input,
      documentBatchId,
    });
  } catch (error) {
    if (!(error instanceof CommitOutcomeUnknownError)) throw error;
    try {
      if (await isCommitRecorded(input.requestTrace)) return error.result;
    } catch (reconciliationError) {
      throw new DemoResetOutcomeUnknownError(
        `The TestDB reset outcome could not be confirmed for request ${input.requestTrace}. Do not retry until its audit record is checked.`,
        { cause: reconciliationError },
      );
    }
    throw new DemoResetOutcomeUnknownError(
      `The TestDB reset outcome could not be confirmed for request ${input.requestTrace}. Do not retry until its audit record is checked.`,
      { cause: error },
    );
  }
}
