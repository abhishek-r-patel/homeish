// Run P71A schedule catch-up and one-per-event Staff reminders with the service role.
import 'server-only';

import { z } from 'zod';
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { privilegedClient } from './server-client';
import { sendNotificationPushesForRequest } from './notification-delivery';

const resultSchema = z
  .object({
    shiftsAdded: z.number().int().nonnegative(),
    reminders: z.number().int().nonnegative(),
    expiredPeriods: z.number().int().nonnegative(),
    recordsDeleted: z.number().int().nonnegative(),
  })
  .strict();

export async function runStaffFollowupDailyTaskPrivileged(
  societyId: string,
  periodKey: string,
) {
  const result = resultSchema.parse(
    await invokeUntypedRpc<unknown>(privilegedClient, 'staff_daily_task', {
      p_society_id: societyId,
      p_period_key: periodKey,
    }),
  );
  const inspection = z
    .object({ notices: z.number().int().nonnegative() })
    .strict()
    .parse(
      await invokeUntypedRpc<unknown>(
        privilegedClient,
        'service_request_inspection_daily',
        { p_society_id: societyId, p_period_key: periodKey },
      ),
    );
  await sendNotificationPushesForRequest(`staff-daily-${periodKey}`);
  await sendNotificationPushesForRequest(`inspection-daily-${periodKey}`);
  return { ...result, reminders: result.reminders + inspection.notices };
}
