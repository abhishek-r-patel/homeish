// Run replay-safe annual Directory protection reminders and restoration checks.
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { privilegedClient } from './server-client';

export async function runDirectoryFollowupsPrivileged(
  societyId: string,
  periodKey: string,
) {
  return invokeUntypedRpc<unknown>(
    privilegedClient,
    'directory_followups_run',
    {
      p_society_id: societyId,
      p_period_key: periodKey,
      p_request_id: `directory:${societyId}:${periodKey}`,
    },
  );
}
