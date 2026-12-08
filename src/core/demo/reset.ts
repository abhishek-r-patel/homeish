// Atomic database reset plus durable, idempotent Storage cleanup for P61 demos.
import 'server-only';
import { z } from 'zod';
import { serverEnvironment } from '../config/server-env';
import { AppError } from '../errors';
import { sendTransactionalEmail } from '../privileged/transactional-email';
import { todayInIndia } from '@/lib/india-time';
import {
  acquireDemoResetLock,
  applyDemoReset,
  claimScheduledDemoReset,
  completeDemoFileCleanup,
  pendingDemoFileCleanup,
  planDemoReset,
  recordDemoResetResult,
  releaseDemoResetLock,
  removeDemoStorageObjects,
} from '../privileged/demo';

const cleanupEntrySchema = z.object({
  batchId: z.string().min(1).max(120),
  bucket: z.string().min(1),
  path: z.string().min(1).max(500),
});

export const demoSettingsSchema = z.object({
  scheduleEnabled: z.boolean(),
  scheduleWeekdays: z.array(z.number().int().min(1).max(7)).min(1),
  lastRunAt: z.iso.datetime({ offset: true }).nullable(),
  lastRunResult: z.enum(['succeeded', 'failed', 'stopped']).nullable(),
  lastRunMessage: z.string().nullable(),
});

export type DemoSettings = z.infer<typeof demoSettingsSchema>;

function parseCleanupEntries(value: unknown) {
  return z.array(cleanupEntrySchema).parse(value);
}

async function closeCleanupBatch(batchId: string) {
  await completeDemoFileCleanup(batchId);
}

async function cleanQueuedFiles(entries: unknown) {
  const parsed = parseCleanupEntries(entries);
  const batches = new Map<string, Map<string, string[]>>();
  for (const entry of parsed) {
    const buckets = batches.get(entry.batchId) ?? new Map<string, string[]>();
    const paths = buckets.get(entry.bucket) ?? [];
    paths.push(entry.path);
    buckets.set(entry.bucket, paths);
    batches.set(entry.batchId, buckets);
  }
  for (const [batchId, buckets] of batches) {
    for (const [bucket, paths] of buckets) {
      await removeDemoStorageObjects(bucket, paths);
    }
    await closeCleanupBatch(batchId);
  }
}

async function cleanupPendingFiles() {
  const pending = await pendingDemoFileCleanup();
  await cleanQueuedFiles(pending);
}

async function recordResetResult(
  resetDay: string,
  result: 'succeeded' | 'failed' | 'stopped',
  message: string,
  requestId: string,
) {
  await recordDemoResetResult({
    message,
    requestTrace: requestId,
    result,
    runDate: resetDay,
  });
}

async function emailResetFailure(requestId: string) {
  const to = serverEnvironment.server.DEVELOPER_ALERT_EMAIL;
  if (!to) return;
  await sendTransactionalEmail({
    subject: 'Homeish demo reset failed',
    textContent: `The Homeish demo reset failed. Review the critical error for request ${requestId}. The database change rolled back, or its file-cleanup batch remains queued for retry.`,
    to: { email: to, name: 'Homeish developer' },
  });
}

export async function resetDemo(resetDay = todayInIndia(), requestId: string) {
  let lockAcquired = false;
  try {
    await acquireDemoResetLock(requestId);
    lockAcquired = true;
    await cleanupPendingFiles();
    await planDemoReset();
    const result = z
      .object({
        cleanupBatchId: z.string().min(1).max(120),
        storagePaths: z.array(
          z.object({
            bucket: z.string().min(1),
            path: z.string().min(1).max(500),
          }),
        ),
      })
      .parse(await applyDemoReset(resetDay, requestId));
    await cleanQueuedFiles(
      result.storagePaths.map((entry) => ({
        ...entry,
        batchId: result.cleanupBatchId,
      })),
    );
    await recordResetResult(
      resetDay,
      'succeeded',
      'Demo records, sessions and files were reset.',
      requestId,
    );
    return result;
  } catch (error) {
    if (!lockAcquired) {
      const databaseCode =
        typeof error === 'object' &&
        error !== null &&
        'cause' in error &&
        typeof error.cause === 'object' &&
        error.cause !== null &&
        'code' in error.cause
          ? String(error.cause.code)
          : '';
      if (databaseCode === '55000') {
        throw new AppError('CONFLICT', {
          message: 'A demo reset is already running.',
          reason: 'invalid_state',
        });
      }
    } else {
      await recordResetResult(
        resetDay,
        'failed',
        'The reset did not complete; review the reference ID.',
        requestId,
      ).catch(() => undefined);
      await emailResetFailure(requestId).catch(() => undefined);
    }
    throw error;
  } finally {
    if (lockAcquired) await releaseDemoResetLock(requestId);
  }
}

export async function runScheduledDemoReset(requestId: string) {
  if (serverEnvironment.routing.APP_DEPLOYMENT === 'shared') {
    return { status: 'skipped', reason: 'shared deployment' } as const;
  }
  const resetDay = todayInIndia();
  const claimed = await claimScheduledDemoReset(resetDay, requestId);
  if (!claimed) {
    return {
      status: 'skipped',
      reason: 'schedule disabled, weekday or duplicate',
    } as const;
  }
  await resetDemo(resetDay, requestId);
  return { status: 'reset' } as const;
}
