// Run replay-safe aggregate storage snapshots and privacy follow-ups per society.
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { privilegedClient } from './server-client';

export async function runStorageInventoryPrivileged(periodKey: string) {
  return invokeUntypedRpc<number>(privilegedClient, 'storage_snapshot_run', {
    p_measured_on: periodKey,
  });
}

export async function runPrivacyFollowupsPrivileged(
  societyId: string,
  periodKey: string,
) {
  return invokeUntypedRpc<number>(privilegedClient, 'privacy_followups_run', {
    p_society_id: societyId,
    p_period_key: periodKey,
  });
}
