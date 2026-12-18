// Read and update personal P71A Staff push preferences in the current society.
import 'server-only';

import { z } from 'zod';
import { AppError, createRequestId } from '../errors';
import { buildRequestContext } from '../tenancy/request-context';
import {
  staffAlertInputSchema,
  staffTopicsSchema,
} from '@/modules/staff/schemas/cover';
import { staffRpc } from '@/modules/staff/server/queries';
import { parseStaffInput } from '@/modules/staff/server/operation-context';

export async function getStaffNotificationTopics() {
  const context = await buildRequestContext(createRequestId());
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (
    !context.enabledModules.has('staff') &&
    !context.enabledModules.has('service_request')
  )
    return [];
  return staffRpc(
    context,
    'notifications_staff_topics',
    { p_society_id: context.societyId },
    staffTopicsSchema,
    'Could not load Staff alert settings.',
  );
}

export async function setStaffNotificationTopic(
  input: unknown,
  requestId: string,
) {
  const values = parseStaffInput(staffAlertInputSchema, input);
  const context = await buildRequestContext(requestId);
  if (!context.societyId) throw new AppError('FORBIDDEN');
  await staffRpc(
    context,
    'notifications_set_staff_push',
    {
      p_society_id: context.societyId,
      p_topic: values.topic,
      p_enabled: values.enabled,
      p_request_id: context.requestId,
    },
    z.unknown(),
    'Could not save the Staff alert setting.',
  );
}

export async function resetStaffNotificationTopics(requestId: string) {
  const context = await buildRequestContext(requestId);
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return staffRpc(
    context,
    'notifications_reset_staff_push',
    {
      p_society_id: context.societyId,
      p_request_id: context.requestId,
    },
    z.number().int().nonnegative(),
    'Could not reset Staff alert settings.',
  );
}
