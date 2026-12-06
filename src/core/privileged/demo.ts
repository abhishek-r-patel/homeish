// Narrow privileged boundary for P61 Auth Admin, reset and Storage operations.
import 'server-only';
import { z } from 'zod';
import { serverEnvironment } from '../config/server-env';
import {
  applyDemoWithDocument,
  createDemoDocumentClient,
} from './demo-document.mjs';
import { privilegedClient } from './server-client';

export async function resolveDemoTryAsAccount(input: {
  role: string;
  societySlug: string;
  requestTrace: string;
}) {
  const { data, error } = await privilegedClient.rpc('demo_try_as_account', {
    p_request_trace: input.requestTrace,
    p_role: input.role,
    p_society_slug: input.societySlug,
  });
  if (error) {
    throw new Error('Could not resolve the reserved demo account.', {
      cause: error,
    });
  }
  return data;
}

export async function createDemoMagicToken(email: string) {
  const { data, error } = await privilegedClient.auth.admin.generateLink({
    email,
    type: 'magiclink',
  });
  if (error || !data?.properties.hashed_token) {
    throw new Error('Could not create the one-time demo sign-in token.', {
      cause: error ?? undefined,
    });
  }
  return data.properties.hashed_token;
}

function requireRpcData<T>(
  result: { data: T; error: { message: string } | null },
  action: string,
) {
  if (result.error) {
    throw new Error(`${action} failed.`, { cause: result.error });
  }
  return result.data;
}

export const acquireDemoResetLock = async (requestTrace: string) =>
  requireRpcData(
    await privilegedClient.rpc('demo_reset_lock_acquire', {
      p_request_trace: requestTrace,
    }),
    'Demo reset lock',
  );

export const releaseDemoResetLock = async (requestTrace: string) =>
  requireRpcData(
    await privilegedClient.rpc('demo_reset_lock_release', {
      p_request_trace: requestTrace,
    }),
    'Demo reset unlock',
  );

export const planDemoReset = async () =>
  requireRpcData(
    await privilegedClient.rpc('demo_reset_plan', {}),
    'Demo reset plan',
  );

export async function applyDemoReset(resetDay: string, requestTrace: string) {
  const client = createDemoDocumentClient(
    serverEnvironment.public.NEXT_PUBLIC_SUPABASE_URL,
    serverEnvironment.server.SUPABASE_SERVICE_ROLE_KEY,
  );
  return applyDemoWithDocument(client, { resetDay, requestTrace }, true);
}

export async function pendingDemoFileCleanup() {
  return requireRpcData(
    await privilegedClient.rpc('demo_file_cleanup_pending', {}),
    'Demo file cleanup lookup',
  );
}

export async function completeDemoFileCleanup(batchId: string) {
  return requireRpcData(
    await privilegedClient.rpc('demo_file_cleanup_complete', {
      p_batch_id: batchId,
    }),
    'Demo file cleanup completion',
  );
}

export async function claimScheduledDemoReset(
  runDate: string,
  requestTrace: string,
) {
  return requireRpcData(
    await privilegedClient.rpc('demo_scheduled_reset_claim', {
      p_request_trace: requestTrace,
      p_run_date: runDate,
    }),
    'Scheduled demo reset claim',
  );
}

export async function recordDemoResetResult(input: {
  message: string;
  requestTrace: string;
  result: 'succeeded' | 'failed' | 'stopped';
  runDate: string;
}) {
  return requireRpcData(
    await privilegedClient.rpc('demo_reset_record_result', {
      p_message: input.message,
      p_request_trace: input.requestTrace,
      p_result: input.result,
      p_run_date: input.runDate,
    }),
    'Demo reset result',
  );
}

export async function removeDemoStorageObjects(
  bucket: string,
  paths: string[],
) {
  const safePaths = z.array(z.string().min(1).max(500)).parse(paths);
  const { error } = await privilegedClient.storage
    .from(bucket)
    .remove(safePaths);
  if (error) {
    throw new Error(`Could not remove old ${bucket} demo files.`, {
      cause: error,
    });
  }
}
