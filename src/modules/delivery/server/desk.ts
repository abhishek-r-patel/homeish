// Manage delivery locations, one-step moves and signed stock counts.
import 'server-only';
import { z } from 'zod';
import { runDeliveryCustodyPrivileged } from '../../../core/privileged';
import { locationSchema } from '../schemas/custody';
import { uuid } from '../schemas/delivery';
import { getContext, parseInput, privilegedRpc, rpc } from './service-helpers';
import { requireCustodyGuard } from './custody-access';

const guardQueueSchema = z
  .object({
    requested: z.array(
      z
        .object({
          id: uuid,
          unitId: uuid,
          unit: z.string(),
          company: z.string(),
          type: z.string(),
          version: z.number().int(),
        })
        .strict(),
    ),
    stock: z.array(
      z
        .object({
          id: uuid,
          unitId: uuid,
          unit: z.string(),
          company: z.string(),
          type: z.string(),
          reference: z.string(),
          deskId: uuid,
          shelfId: uuid,
          desk: z.string(),
          shelf: z.string(),
          receivedAt: z.string(),
          version: z.number().int(),
        })
        .strict(),
    ),
    counts: z.array(
      z
        .object({
          id: uuid,
          deskId: uuid,
          version: z.number().int(),
          expected: z.number().int(),
          checked: z.number().int(),
          lines: z.array(
            z
              .object({
                id: uuid,
                entryId: uuid.nullable(),
                reference: z.string().nullable(),
                result: z.enum(['unchecked', 'found', 'missing', 'extra']),
                version: z.number().int(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
    resolutionCases: z.array(
      z
        .object({
          id: uuid,
          entryId: uuid,
          kind: z.enum(['return', 'damage', 'disposal']),
          unit: z.string(),
          reference: z.string().nullable(),
          company: z.string(),
          version: z.number().int(),
        })
        .strict(),
    ),
  })
  .strict();

export async function listDeliveryLocations() {
  const { context, societyId } = await getContext('delivery:list');
  const result = await rpc<unknown>(
    context,
    'delivery_locations_list',
    { p_society_id: societyId },
    'Could not load delivery locations.',
  );
  return z.array(locationSchema).parse(result);
}

export async function getDeliveryGuardQueue() {
  const { context, societyId } = await requireCustodyGuard();
  return guardQueueSchema.parse(
    await rpc(
      context,
      'delivery_custody_guard_queue',
      { p_society_id: societyId },
      'Could not load the delivery desk queue.',
    ),
  );
}

export async function saveDeliveryLocation(input: unknown, requestId: string) {
  const parsed = parseInput(
    z
      .object({
        deskId: uuid.nullable(),
        shelfId: uuid.nullable(),
        name: z.string().trim().min(1).max(60),
        expectedVersion: z.number().int().positive().nullable(),
      })
      .strict(),
    input,
  );
  const { context, societyId } = await getContext(
    'delivery:settings:manage',
    true,
  );
  return privilegedRpc(
    runDeliveryCustodyPrivileged('delivery_save_location', {
      p_actor_id: context.userId,
      p_society_id: societyId,
      p_desk_id: parsed.deskId,
      p_shelf_id: parsed.shelfId,
      p_name: parsed.name,
      p_expected_version: parsed.expectedVersion,
      p_request_id: requestId,
    }),
    'Could not save the delivery location.',
  );
}

export async function archiveDeliveryLocation(
  deskId: string,
  shelfId: string | null,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'delivery:settings:manage',
    true,
  );
  return privilegedRpc(
    runDeliveryCustodyPrivileged('delivery_archive_location', {
      p_actor_id: context.userId,
      p_society_id: societyId,
      p_desk_id: uuid.parse(deskId),
      p_shelf_id: shelfId ? uuid.parse(shelfId) : null,
      p_request_id: requestId,
    }),
    'Could not archive the delivery location.',
  );
}

export async function moveDelivery(input: unknown, requestId: string) {
  const parsed = parseInput(
    z
      .object({
        entryId: uuid,
        shelfId: uuid,
        expectedDeskId: uuid,
        expectedVersion: z.number().int().nonnegative(),
      })
      .strict(),
    input,
  );
  const { context, guard } = await requireCustodyGuard();
  return privilegedRpc(
    runDeliveryCustodyPrivileged('delivery_move', {
      p_actor_id: context.userId,
      p_guard_id: guard.id,
      p_entry_id: parsed.entryId,
      p_destination_shelf_id: parsed.shelfId,
      p_expected_desk_id: parsed.expectedDeskId,
      p_expected_version: parsed.expectedVersion,
      p_request_id: requestId,
    }),
    'Could not move the parcel.',
  );
}

export async function startDeliveryCount(deskId: string, requestId: string) {
  const { context, guard } = await requireCustodyGuard();
  return privilegedRpc(
    runDeliveryCustodyPrivileged('delivery_start_count', {
      p_actor_id: context.userId,
      p_guard_id: guard.id,
      p_desk_id: uuid.parse(deskId),
      p_request_id: requestId,
    }),
    'Could not start the desk count.',
  );
}

export async function checkDeliveryCountLine(
  lineId: string,
  result: 'found' | 'missing',
  actualReference: string,
  requestId: string,
) {
  const { context, guard } = await requireCustodyGuard();
  return privilegedRpc(
    runDeliveryCustodyPrivileged('delivery_check_count_line', {
      p_actor_id: context.userId,
      p_guard_id: guard.id,
      p_line_id: uuid.parse(lineId),
      p_result: z.enum(['found', 'missing']).parse(result),
      p_actual_reference: z.string().trim().max(24).parse(actualReference),
      p_request_id: requestId,
    }),
    'Could not record the count line.',
  );
}

export async function signDeliveryCount(
  countId: string,
  expectedVersion: number,
  requestId: string,
) {
  const { context, guard } = await requireCustodyGuard();
  return privilegedRpc(
    runDeliveryCustodyPrivileged('delivery_sign_count', {
      p_actor_id: context.userId,
      p_guard_id: guard.id,
      p_count_id: uuid.parse(countId),
      p_expected_version: z.number().int().positive().parse(expectedVersion),
      p_request_id: requestId,
    }),
    'Could not sign the desk count.',
  );
}

export async function addDeliveryCountExtra(
  countId: string,
  reference: string,
  requestId: string,
) {
  const { context, guard } = await requireCustodyGuard();
  return privilegedRpc(
    runDeliveryCustodyPrivileged('delivery_add_count_extra', {
      p_actor_id: context.userId,
      p_guard_id: guard.id,
      p_count_id: uuid.parse(countId),
      p_reference: z.string().trim().min(3).max(24).parse(reference),
      p_request_id: requestId,
    }),
    'Could not add the unexpected stock line.',
  );
}
