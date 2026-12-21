// Verify the hosted demo transaction guard and ambiguous-commit handling.
import { describe, expect, it, vi } from 'vitest';
import {
  applyPreparedResetWithClient,
  DemoResetOutcomeUnknownError,
  DemoResetPostgresError,
  hasCommittedResetWithClient,
  hostedResetConnectionOptions,
} from '../../scripts/demo-reset-postgres.mjs';

const certificate = `-----BEGIN CERTIFICATE-----
MIIC4DCCAcigAwIBAgIJAOBedEWqAnb8MA0GCSqGSIb3DQEBCwUAMCQxIjAgBgNVBAMTGUhvbWV
pc2ggc3ludGhldGljIHRlc3QgQ0EwIBcNMTkxMjMxMTgzMDAwWhgPMjExOTEyMzExODMwMDBaMC
QxIjAgBgNVBAMTGUhvbWVpc2ggc3ludGhldGljIHRlc3QgQ0EwggEiMA0GCSqGSIb3DQEBAQUAA4
IBDwAwggEKAoIBAQDagctP2ibvVZISZkzuN976/xQgD5Y5P3o5HQ5XOvSncQiH6q76swKrtbReJr
hqErR0RNLSX/iLY433EFFIu7tbWGxYRBz45spH/8vqhJx4ug7T/3m4FTqrQ27m0vH93m46jeyV3/
ZgTzMqNnpCVf9l46pSGhTDVG/8/2IfmzEacX+zOk0cEtXUDYHSrH6maaoh46BDuUKbBTV7L9iVVb
L+XpZbjP2dcPmn33KOSOYQ8gAkynctz9da6Cs8Pxay20uVZ5kDjrpKfKGhchiL2Me4SyJN8N7nz6
tgxzeo7TjgoJXhZX8NhW5hXs8+VQCVw7o+qQ1sbf5HWin0KHydZ4OBAgMBAAGjEzARMA8GA1UdEw
EB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAM2ZDWxxSbi7jufI9ikJmVqixOgt8Nu8zzQXZ2
6aVhQJONdxZGWDqTOcY3alnf0o0VuBzerdcfuNuUN3T/KmprQeCVqRPPtKJXr2pg66tZ/pNKrWtF
l8D0rDSpOZp72EyNWr3F9OYr57GwMeUVSSylWg/vz+l9h2Rso3bhysfsMNKtDzTMpjPF3zZXTEOh
LFDQO1Jx3DE/msM8V6TeCa5FBkRf/TFw0hWwEHVeyX2+1hqybxyvieoLfugpM2xH9qGKsTCZ7MIa
0uhEiQrKaYfx9gaMhh7bsgPQDQ4498NNVSFeKZj8rlBWG1OczWqQS438tcQL/Cz8ilDkbKMloQLmo=
-----END CERTIFICATE-----`;

const apiUrl = 'https://oqyagsabodaueghtrocv.supabase.co';
const databaseUrl =
  'postgresql://postgres.oqyagsabodaueghtrocv:synthetic-password@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=verify-full';
const input = {
  resetDay: '2027-01-23',
  requestTrace: 'reset-postgres-test',
};

type QueryResult = { rows: Array<Record<string, unknown>> };
type QueryImplementation = (
  sql: string,
  values?: unknown[],
) => Promise<QueryResult>;

function createClient(
  queryImplementation: QueryImplementation = async () => ({ rows: [] }),
) {
  return {
    query: vi.fn(queryImplementation),
  };
}

describe('hosted reset connection guard', () => {
  it('pins the API and session-mode database target and verifies the CA', () => {
    const options = hostedResetConnectionOptions(
      apiUrl,
      databaseUrl,
      certificate,
    );
    expect(options).toMatchObject({
      host: 'aws-0-ap-south-1.pooler.supabase.com',
      port: 5432,
      user: 'postgres.oqyagsabodaueghtrocv',
      database: 'postgres',
    });
    expect(options).not.toHaveProperty('connectionString');
    expect(options.ssl).toEqual({
      ca: certificate,
      rejectUnauthorized: true,
    });
  });

  it.each([
    [
      'API target mismatch',
      'https://yhwadldjeyirkgbmoctb.supabase.co',
      databaseUrl,
    ],
    [
      'demo API with the TestDB database',
      'https://iauusmylbymplqtheinp.supabase.co',
      databaseUrl,
    ],
    [
      'database project mismatch',
      apiUrl,
      'postgresql://postgres.otherref:password@aws-0-ap-south-1.pooler.supabase.com:5432/postgres',
    ],
    [
      'transaction-mode port',
      apiUrl,
      'postgresql://postgres.oqyagsabodaueghtrocv:password@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
    ],
  ])('refuses %s without exposing credentials', (_name, api, database) => {
    expect(() =>
      hostedResetConnectionOptions(api, database, certificate),
    ).toThrow(DemoResetPostgresError);
    try {
      hostedResetConnectionOptions(api, database, certificate);
    } catch (error) {
      if (error instanceof Error) {
        expect(error.message).not.toContain('synthetic-password');
        expect(error.message).not.toContain('password');
      }
    }
  });

  it('pins the homeish-demo session pooler when the API is the demo project', () => {
    const options = hostedResetConnectionOptions(
      'https://iauusmylbymplqtheinp.supabase.co',
      databaseUrl.replaceAll('oqyagsabodaueghtrocv', 'iauusmylbymplqtheinp'),
      certificate,
    );
    expect(options.user).toBe('postgres.iauusmylbymplqtheinp');
  });

  it('refuses missing, invalid or weakened TLS settings', () => {
    expect(() => hostedResetConnectionOptions(apiUrl, databaseUrl, '')).toThrow(
      'CA certificate is required',
    );
    expect(() =>
      hostedResetConnectionOptions(
        apiUrl,
        databaseUrl.replace('sslmode=verify-full', 'sslmode=require'),
        certificate,
      ),
    ).toThrow('may include only sslmode=verify-full');
  });

  it('refuses libpq query parameters that could override the pinned target', () => {
    for (const override of ['host=localhost', 'port=6543', 'user=postgres']) {
      expect(() =>
        hostedResetConnectionOptions(
          apiUrl,
          `${databaseUrl}&${override}`,
          certificate,
        ),
      ).toThrow('other query parameters are not allowed');
    }
  });
});

describe('hosted reset transaction', () => {
  it('checks prior commits by parameterized trace on the privileged database connection', async () => {
    const client = createClient(async () => ({
      rows: [{ committed: true }],
    }));
    await expect(
      hasCommittedResetWithClient(client, input.requestTrace),
    ).resolves.toBe(true);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('FROM public.audit_logs'),
      ['demo.reset.database', input.requestTrace],
    );
  });

  it('sets the local timeout and service-role claims before the atomic apply', async () => {
    const result = {
      cleanupBatchId: input.requestTrace,
      storagePaths: [],
    };
    const client = createClient(async (sql) =>
      sql.includes('demo_apply_prepared')
        ? { rows: [{ result }] }
        : { rows: [] },
    );
    await expect(
      applyPreparedResetWithClient(
        client,
        input,
        'prepared-batch',
        async () => false,
      ),
    ).resolves.toEqual(result);
    expect(client.query.mock.calls.map(([sql]) => sql)).toEqual([
      'BEGIN',
      'SET LOCAL ROLE service_role',
      "SELECT set_config('statement_timeout', $1, true)",
      "SELECT set_config('request.jwt.claims', $1, true)",
      "SELECT set_config('request.jwt.claim.role', $1, true)",
      'SELECT public.demo_apply_prepared($1, $2, $3, true) AS result',
      'COMMIT',
    ]);
    expect(client.query.mock.calls[2]?.[1]).toEqual(['300s']);
    expect(client.query.mock.calls[3]?.[1]).toEqual([
      JSON.stringify({ role: 'service_role' }),
    ]);
    expect(client.query.mock.calls[5]?.[1]).toEqual([
      input.resetDay,
      input.requestTrace,
      'prepared-batch',
    ]);
  });

  it('rolls back a failed apply before reporting failure', async () => {
    const client = createClient(async (sql) => {
      if (sql.includes('demo_apply_prepared')) {
        throw Object.assign(new Error('database details'), { code: '57014' });
      }
      return { rows: [] };
    });
    await expect(
      applyPreparedResetWithClient(
        client,
        input,
        'prepared-batch',
        async () => false,
      ),
    ).rejects.toThrow('transaction was rolled back');
    expect(client.query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
  });

  it('keeps the result when the commit reply is lost but the audit confirms it', async () => {
    const result = { cleanupBatchId: input.requestTrace, storagePaths: [] };
    const client = createClient(async (sql) => {
      if (sql.includes('demo_apply_prepared')) return { rows: [{ result }] };
      if (sql === 'COMMIT') throw new Error('connection reset');
      return { rows: [] };
    });
    const isCommitRecorded = vi.fn(async () => true);
    await expect(
      applyPreparedResetWithClient(
        client,
        input,
        'prepared-batch',
        isCommitRecorded,
      ),
    ).resolves.toEqual(result);
    expect(isCommitRecorded).toHaveBeenCalledWith(input.requestTrace);
  });

  it('does not claim failure or allow retry when commit status is unconfirmed', async () => {
    const result = { cleanupBatchId: input.requestTrace, storagePaths: [] };
    const client = createClient(async (sql) => {
      if (sql.includes('demo_apply_prepared')) return { rows: [{ result }] };
      if (sql === 'COMMIT') throw new Error('connection reset');
      return { rows: [] };
    });
    await expect(
      applyPreparedResetWithClient(
        client,
        input,
        'prepared-batch',
        async () => false,
      ),
    ).rejects.toBeInstanceOf(DemoResetOutcomeUnknownError);
    expect(client.query.mock.calls.at(-1)?.[0]).toBe('COMMIT');
  });

  it('leaves the outcome unknown when rollback cannot be confirmed', async () => {
    const client = createClient(async (sql) => {
      if (sql.includes('demo_apply_prepared')) {
        throw new Error('database details');
      }
      if (sql === 'ROLLBACK') throw new Error('connection reset');
      return { rows: [] };
    });
    await expect(
      applyPreparedResetWithClient(
        client,
        input,
        'prepared-batch',
        async () => false,
      ),
    ).rejects.toBeInstanceOf(DemoResetOutcomeUnknownError);
  });
});
