// Verify and complete a numbered parcel handoff as the identified guard.
import 'server-only';
import { AppError, ValidationError } from '../../../core/errors';
import { runDeliveryCustodyPrivileged } from '../../../core/privileged';
import { enforceRateLimit } from '../../../core/rate-limit';
import {
  pickupConfirmSchema,
  pickupVerificationSchema,
  pickupVerifySchema,
} from '../schemas/custody';
import { requireCustodyGuard } from './custody-access';
import { parseInput, privilegedRpc } from './service-helpers';

export async function verifyDeliveryPickup(input: unknown, requestId: string) {
  const parsed = parseInput(pickupVerifySchema, input);
  const { context, guard, societyId, sessionDigest } =
    await requireCustodyGuard();
  try {
    const result = await privilegedRpc(
      runDeliveryCustodyPrivileged<unknown>('delivery_verify_pickup', {
        p_actor_id: context.userId,
        p_guard_id: guard.id,
        p_session_digest: sessionDigest,
        p_society_id: societyId,
        p_desk_id: parsed.deskId,
        p_unit_id: parsed.unitId,
        p_number: parsed.number,
        p_entry_id: parsed.entryId ?? null,
      }),
      'Could not verify the pickup number.',
    );
    if (
      typeof result === 'object' &&
      result !== null &&
      Reflect.get(result, 'valid') === false
    ) {
      throw new ValidationError({
        number:
          Reflect.get(result, 'locked') === true
            ? 'The package is locked. Ask a household member to replace the number.'
            : 'The package number is not correct.',
      });
    }
    return pickupVerificationSchema.parse(result);
  } catch (error) {
    if (error instanceof AppError && error.code === 'VALIDATION_FAILED') {
      await Promise.all([
        enforceRateLimit(
          'deliveryPickupFlatFailures',
          `${guard.id}:${parsed.unitId}`,
          requestId,
        ),
        enforceRateLimit('deliveryPickupGuardFailures', guard.id, requestId),
        enforceRateLimit('deliveryPickupSocietyFailures', societyId, requestId),
      ]);
    }
    throw error;
  }
}

export async function confirmDeliveryPickup(input: unknown, requestId: string) {
  const parsed = parseInput(pickupConfirmSchema, input);
  const { context, guard, sessionDigest } = await requireCustodyGuard();
  return privilegedRpc(
    runDeliveryCustodyPrivileged<unknown>('delivery_confirm_pickup', {
      p_actor_id: context.userId,
      p_guard_id: guard.id,
      p_session_digest: sessionDigest,
      p_handle: parsed.handle,
      p_reference_checked: parsed.referenceChecked,
      p_collector_id: parsed.collectorId,
      p_other_name: parsed.otherName,
      p_client_request_id: parsed.clientRequestId,
      p_request_id: requestId,
    }),
    'Could not confirm the parcel handoff.',
  );
}
