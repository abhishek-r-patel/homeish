// Manage per-unit Delivery preferences and expected-delivery records.
import 'server-only';
import { z } from 'zod';
import { AppError, ValidationError } from '../../../core/errors';
import {
  preAnnounceSchema,
  preferenceSchema,
  uuid,
  type DeliveryPreAnnouncement,
  type DeliveryPreference,
} from '../schemas/delivery';
import { getContext, parseInput, rpc } from './service-helpers';

export async function getDeliveryPreference(unitId: string) {
  const { context, societyId } = await getContext('delivery:preference:read');
  const parsedUnitId = uuid.safeParse(unitId);
  if (!parsedUnitId.success) {
    throw new ValidationError({ unitId: 'Choose a unit.' });
  }
  const preferences = await rpc<DeliveryPreference[]>(
    context,
    'delivery_preference_get',
    { p_society_id: societyId, p_unit_id: parsedUnitId.data },
    'Could not load the delivery preference.',
  );
  const preference = preferences[0];
  if (!preference) {
    throw new Error('The delivery preference response was empty.');
  }
  return preference;
}

export async function setDeliveryPreference(
  unitId: string,
  rule: unknown,
  requestId: string,
) {
  const { context } = await getContext('delivery:preference:manage', true);
  const parsedUnitId = uuid.safeParse(unitId);
  const parsedRule = preferenceSchema.safeParse(rule);
  if (!parsedUnitId.success || !parsedRule.success) {
    throw new ValidationError({ form: 'Choose a valid delivery preference.' });
  }
  return rpc<DeliveryPreference>(
    context,
    'delivery_preference_set',
    {
      p_unit_id: parsedUnitId.data,
      p_rule: parsedRule.data,
      p_request_id: requestId,
    },
    'Could not update the delivery preference.',
  );
}

export async function listDeliveryPreAnnouncements(
  unitIds?: string[],
): Promise<DeliveryPreAnnouncement[]> {
  const { context, societyId } = await getContext('delivery:list');
  const staff = context.roles.some((role) =>
    ['admin', 'committee', 'guard'].includes(role),
  );
  let scope: (string | null)[];
  if (unitIds) {
    const parsed = z.array(uuid).max(50).safeParse(unitIds);
    if (!parsed.success)
      throw new ValidationError({ unitId: 'Choose a unit.' });
    scope = parsed.data;
  } else if (staff) {
    scope = [null];
  } else {
    throw new AppError('FORBIDDEN');
  }
  const result = await Promise.all(
    scope.map((unitId) =>
      rpc<DeliveryPreAnnouncement[]>(
        context,
        'delivery_pre_announce_list',
        { p_society_id: societyId, p_unit_id: unitId },
        'Could not load expected deliveries.',
      ),
    ),
  );
  return result
    .flat()
    .sort((left, right) =>
      left.expected_from.localeCompare(right.expected_from),
    );
}

export async function preAnnounceDelivery(input: unknown, requestId: string) {
  const { context, societyId } = await getContext('delivery:announce', true);
  const parsed = parseInput(preAnnounceSchema, input);
  return rpc<DeliveryPreAnnouncement>(
    context,
    'delivery_pre_announce_create',
    {
      p_society_id: societyId,
      p_unit_id: parsed.unitId,
      p_platform: parsed.platform,
      p_expected_from: parsed.expectedFrom,
      p_expected_to: parsed.expectedTo,
      p_client_request_id: parsed.clientRequestId,
      p_request_id: requestId,
    },
    'Could not save the expected delivery.',
  );
}

export async function cancelDeliveryPreAnnouncement(
  announcementId: string,
  requestId: string,
) {
  const { context, societyId } = await getContext('delivery:announce', true);
  const parsedId = uuid.safeParse(announcementId);
  if (!parsedId.success) {
    throw new ValidationError({
      announcementId: 'Choose an expected delivery.',
    });
  }
  return rpc<DeliveryPreAnnouncement>(
    context,
    'delivery_pre_announce_cancel',
    {
      p_society_id: societyId,
      p_announcement_id: parsedId.data,
      p_request_id: requestId,
    },
    'Could not cancel the expected delivery.',
  );
}
