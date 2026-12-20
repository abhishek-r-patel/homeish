// Advance finite Away periods and replay-safe expiry work.
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { privilegedClient } from './server-client';

export async function runAwayDailyPrivileged(periodKey: string) {
  return invokeUntypedRpc<unknown>(privilegedClient, 'away_daily_run', {
    p_period_key: periodKey,
    p_request_id: `away:${periodKey}`,
  });
}
