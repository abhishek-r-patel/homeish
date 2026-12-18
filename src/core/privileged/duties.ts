// Run P69 Duty catch-up, source reconciliation and one daily summary per society.
import 'server-only';
import { z } from 'zod';
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { privilegedClient } from './server-client';

const resultSchema = z
  .object({
    enabled: z.boolean(),
    notices: z.number().int().min(0),
  })
  .passthrough();

export async function runDutiesDailyTaskPrivileged(
  societyId: string,
  periodKey: string,
) {
  const result = await invokeUntypedRpc<unknown>(
    privilegedClient,
    'duties_daily_run',
    { p_society_id: societyId, p_period_key: periodKey },
  );
  return resultSchema.parse(result);
}
