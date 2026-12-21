// Run replay-safe Metering seasonal reminders with the service-role boundary.
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { privilegedClient } from './server-client';

export async function runMeteringSeasonalRemindersPrivileged(
  societyId: string,
  periodKey: string,
) {
  return invokeUntypedRpc<number>(
    privilegedClient,
    'metering_seasonal_reminders_run',
    {
      p_society_id: societyId,
      p_period_key: periodKey,
    },
  );
}
