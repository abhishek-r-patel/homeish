// Run P70 physical receipt and refusal transitions behind verified guard access.
import 'server-only';
import { z } from 'zod';
import { runDeliveryCustodyPrivileged } from '../../../core/privileged';
import { getContext, parseInput, privilegedRpc } from './service-helpers';
import { receivePackageSchema, packageReasonSchema } from '../schemas/custody';
import { requireCustodyGuard } from './custody-access';
import type { DeliveryEntry } from '../schemas/delivery';

export async function receiveDelivery(
  input: unknown,
  requestId: string,
): Promise<DeliveryEntry> {
  const parsed = parseInput(receivePackageSchema, input);
  const { context, guard } = await requireCustodyGuard();
  return privilegedRpc(
    runDeliveryCustodyPrivileged<DeliveryEntry>('delivery_custody_receive', {
      p_actor_id: context.userId,
      p_entry_id: parsed.entryId,
      p_guard_id: guard.id,
      p_reference: parsed.reference,
      p_condition: parsed.condition,
      p_desk_id: parsed.deskId,
      p_shelf_id: parsed.shelfId,
      p_expected_version: parsed.expectedVersion,
      p_request_id: requestId,
    }),
    'Could not record the parcel receipt.',
  );
}

export async function refuseDelivery(
  entryId: string,
  reason: string,
  expectedVersion: number,
  requestId: string,
): Promise<DeliveryEntry> {
  const { context, guard } = await requireCustodyGuard();
  const parsed = parseInput(
    packageReasonSchema.pick({ entryId: true, reason: true }),
    { entryId, reason },
  );
  const version = z.number().int().nonnegative().parse(expectedVersion);
  return privilegedRpc(
    runDeliveryCustodyPrivileged<DeliveryEntry>('delivery_custody_refuse', {
      p_actor_id: context.userId,
      p_entry_id: parsed.entryId,
      p_guard_id: guard.id,
      p_reason: parsed.reason,
      p_expected_version: version,
      p_request_id: requestId,
    }),
    'Could not record the parcel refusal.',
  );
}

export async function activateDeliveryCustody(requestId: string) {
  const { context, societyId } = await getContext(
    'delivery:settings:manage',
    true,
  );
  return privilegedRpc(
    runDeliveryCustodyPrivileged('delivery_custody_activate', {
      p_society_id: societyId,
      p_actor_id: context.userId,
      p_request_id: requestId,
    }),
    'Could not activate delivery custody.',
  );
}
