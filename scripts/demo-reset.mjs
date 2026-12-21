// Reset only labelled P61 demo data, keeping platform audit and non-demo rows.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  applyDemoWithDocument,
  createDemoDocumentClient,
  DemoDocumentError,
} from '../src/core/privileged/demo-document.mjs';
import {
  assertSeedApplyAllowed,
  DemoSeedError,
  describeSeedTarget,
  parseSeedArgs,
} from './demo-seed.mjs';
import {
  applyPreparedResetWithClient,
  createHostedResetClient,
  hasCommittedHostedReset,
  DemoResetOutcomeUnknownError,
  DemoResetPostgresError,
} from './demo-reset-postgres.mjs';

export const USAGE = `Usage: node scripts/with-env.mjs <profile> node scripts/demo-reset.mjs [options]

Mode:
  --dry-run              Print the safe target and reset date only (default)
  --apply                Reset and reseed after all guards pass
  --confirm-demo         Required before the paused hosted demo is reset

Options:
  --reset-day YYYY-MM-DD Reference date for the new relative records
  --request-trace <text>  Short audit trace (1-120 characters)
  --help`;

async function cleanupFiles(client, entries) {
  const batches = new Map();
  for (const entry of entries) {
    if (
      typeof entry !== 'object' ||
      entry === null ||
      typeof entry.batchId !== 'string' ||
      typeof entry.bucket !== 'string' ||
      typeof entry.path !== 'string'
    ) {
      throw new DemoSeedError(
        'Demo file cleanup returned an invalid queued file.',
      );
    }
    const key = entry.batchId;
    const grouped = batches.get(key) ?? new Map();
    const paths = grouped.get(entry.bucket) ?? [];
    paths.push(entry.path);
    grouped.set(entry.bucket, paths);
    batches.set(key, grouped);
  }

  for (const [batchId, buckets] of batches) {
    for (const [bucket, paths] of buckets) {
      const { error } = await client.storage.from(bucket).remove(paths);
      if (error) {
        throw new DemoSeedError(
          `Old ${bucket} files could not be removed; cleanup batch ${batchId} remains queued for retry: ${error.message}`,
        );
      }
    }
    const { error } = await client.rpc('demo_file_cleanup_complete', {
      p_batch_id: batchId,
    });
    if (error) {
      throw new DemoSeedError(
        `Storage cleanup finished, but batch ${batchId} could not be closed: ${error.message}`,
      );
    }
  }
}

export async function applyDemoReset(target, input, environment = process.env) {
  const serviceRoleKey = environment.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new DemoSeedError('SUPABASE_SERVICE_ROLE_KEY is not set.');
  }
  if (target.kind !== 'local') {
    if (
      await hasCommittedHostedReset(
        target.url.origin,
        environment.SUPABASE_DB_URL,
        environment.SUPABASE_DB_CA_CERT,
        input.requestTrace,
      )
    ) {
      throw new DemoSeedError(
        `This request trace already has a committed ${target.label} reset. Check its result and use a new trace for another reset.`,
      );
    }
  }
  const client = createDemoDocumentClient(target.url.origin, serviceRoleKey);
  let lockAcquired = false;
  let preserveLock = false;
  try {
    const { error: lockError } = await client.rpc('demo_reset_lock_acquire', {
      p_request_trace: input.requestTrace,
    });
    if (lockError) {
      throw new DemoSeedError(`Demo reset lock failed: ${lockError.message}`);
    }
    lockAcquired = true;
    const { data: pendingFiles, error: pendingError } = await client.rpc(
      'demo_file_cleanup_pending',
    );
    if (pendingError) {
      throw new DemoSeedError(
        `Pending demo file cleanup could not be read: ${pendingError.message}`,
      );
    }
    await cleanupFiles(client, pendingFiles ?? []);
    const { data: plan, error: planError } =
      await client.rpc('demo_reset_plan');
    if (planError) {
      throw new DemoSeedError(`Demo reset plan failed: ${planError.message}`);
    }
    const data = await applyDemoWithDocument(
      client,
      input,
      true,
      target.kind !== 'local'
        ? async ({ requestTrace, resetDay, documentBatchId }) => {
            const database = createHostedResetClient(
              target.url.origin,
              environment.SUPABASE_DB_URL,
              environment.SUPABASE_DB_CA_CERT,
            );
            let result;
            let operationError;
            try {
              await database.connect();
              result = await applyPreparedResetWithClient(
                database,
                { requestTrace, resetDay },
                documentBatchId,
                (trace) =>
                  hasCommittedHostedReset(
                    target.url.origin,
                    environment.SUPABASE_DB_URL,
                    environment.SUPABASE_DB_CA_CERT,
                    trace,
                  ),
              );
            } catch (error) {
              operationError =
                error instanceof DemoResetPostgresError
                  ? error
                  : new DemoResetPostgresError(
                      `The ${target.label} PostgreSQL reset connection failed.`,
                      { cause: error },
                    );
            }
            try {
              await database.end();
            } catch {
              console.warn(
                `The ${target.label} PostgreSQL connection did not close cleanly; check the reset outcome before retrying.`,
              );
            }
            if (operationError) throw operationError;
            return result;
          }
        : undefined,
    );
    if (
      typeof data?.cleanupBatchId !== 'string' ||
      !Array.isArray(data.storagePaths)
    ) {
      throw new DemoSeedError('Demo reset returned an invalid cleanup batch.');
    }
    await cleanupFiles(
      client,
      data.storagePaths.map((entry) => ({
        ...entry,
        batchId: data.cleanupBatchId,
      })),
    );
    const { error: resultError } = await client.rpc(
      'demo_reset_record_result',
      {
        p_message: 'Demo records, sessions and files were reset.',
        p_request_trace: input.requestTrace,
        p_result: 'succeeded',
        p_run_date: input.resetDay,
      },
    );
    if (resultError) {
      throw new DemoSeedError(
        `Demo reset finished but its result could not be saved: ${resultError.message}`,
      );
    }
    return { plan, result: data };
  } catch (error) {
    if (error instanceof DemoResetOutcomeUnknownError) {
      preserveLock = true;
    } else if (lockAcquired) {
      await client.rpc('demo_reset_record_result', {
        p_message: 'The command did not complete; review the console output.',
        p_request_trace: input.requestTrace,
        p_result: 'failed',
        p_run_date: input.resetDay,
      });
    }
    throw error;
  } finally {
    if (lockAcquired && !preserveLock) {
      const { error: releaseError } = await client.rpc(
        'demo_reset_lock_release',
        {
          p_request_trace: input.requestTrace,
        },
      );
      if (releaseError) {
        throw new DemoSeedError(
          `The reset finished, but its lock could not be released: ${releaseError.message}`,
        );
      }
    }
  }
}

export function buildResetPlan(target, input) {
  return [
    `Demo reset plan (${input.apply ? 'apply' : 'dry run, nothing is written'})`,
    `Target: ${target.label}`,
    `Reference date: ${input.resetDay}`,
    `Request trace: ${input.requestTrace}`,
    'Scope: labelled demo societies, their files/sessions and reserved demo accounts only.',
  ].join('\n');
}

async function main() {
  const parsed = parseSeedArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(USAGE);
    return;
  }
  if (parsed.errors.length || !parsed.input) {
    throw new DemoSeedError(parsed.errors.join('\n'));
  }
  const target = describeSeedTarget(process.env.NEXT_PUBLIC_SUPABASE_URL);
  assertSeedApplyAllowed(target, parsed.input);
  console.log(buildResetPlan(target, parsed.input));
  if (!parsed.input.apply) return;
  const { plan } = await applyDemoReset(target, parsed.input);
  console.log(
    `Reset ${plan?.societyCount ?? 0} demo societies and reseeded both approved societies.`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    await main();
  } catch (error) {
    console.error(
      error instanceof DemoSeedError ||
        error instanceof DemoDocumentError ||
        error instanceof DemoResetPostgresError
        ? error.message
        : 'Demo reset failed.',
    );
    process.exitCode = 1;
  }
}
