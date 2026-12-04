// Developer-only reads and writes for this deployment's demo schedule.
import { z } from 'zod';
import { demoSettingsSchema } from '../demo/reset';
import type { RequestContext } from '../tenancy/request-context';
import { throwDatabaseError } from './operation-context';
import { requireDeveloperContext } from './operation-context';

export async function getDeveloperDemoSettings(context: RequestContext) {
  const { data, error } = await context.db.rpc(
    'developer_demo_settings_get',
    {},
  );
  if (error) throwDatabaseError(error);
  return demoSettingsSchema.parse(data);
}

export async function getDeveloperDemoData() {
  const context = await requireDeveloperContext();
  return getDeveloperDemoSettings(context);
}

export async function saveDeveloperDemoSchedule(
  context: RequestContext,
  input: { enabled: boolean; weekdays: number[] },
) {
  const parsed = z
    .object({
      enabled: z.boolean(),
      weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
    })
    .refine(
      ({ weekdays }) => new Set(weekdays).size === weekdays.length,
      'Choose each weekday once.',
    )
    .parse(input);
  const { data, error } = await context.db.rpc('developer_demo_settings_save', {
    p_request_trace: context.requestId,
    p_schedule_enabled: parsed.enabled,
    p_schedule_weekdays: parsed.weekdays,
  });
  if (error) throwDatabaseError(error);
  return data;
}
