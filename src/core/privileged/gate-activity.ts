// Run bounded gate retention and deduplicated personal Monday summary jobs.
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { privilegedClient } from './server-client';

export async function runGateRetentionPrivileged(periodKey: string) {
  return invokeUntypedRpc<unknown>(
    privilegedClient,
    'gate_activity_retention_run',
    {
      p_today: periodKey,
      p_request_id: `gate-retention:${periodKey}`,
    },
  );
}

export async function runGateWeeklySummaryPrivileged(
  societyId: string,
  periodKey: string,
) {
  return invokeUntypedRpc<number>(privilegedClient, 'gate_weekly_summary_run', {
    p_society_id: societyId,
    p_period_key: periodKey,
    p_request_id: `gate-weekly:${societyId}:${periodKey}`,
  });
}
