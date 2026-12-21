// Run P81's narrow service-role committee follow-up contract.
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { privilegedClient } from './server-client';

export function runCommitteeFollowupDailyTaskPrivileged(
  societyId: string,
  periodKey: string,
) {
  return invokeUntypedRpc(privilegedClient, 'committee_daily_followups', {
    p_society_id: societyId,
    p_period_key: periodKey,
  });
}
