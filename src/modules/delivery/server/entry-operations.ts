// Run Delivery entry, resident decision, override and collection workflows.
import 'server-only';
import { z } from 'zod';
import { ValidationError } from '../../../core/errors';
import { retryOnceOnDuplicate } from '../../../core/db/retry-on-duplicate';
import { verifyFileAttachment } from '../../../core/files/attachments';
import {
  collectDeliveryAsGuardPrivileged,
  createDeliveryEntryPrivileged,
  overrideDeliveryPrivileged,
} from '../../../core/privileged';
import { runDeliveryCustodyPrivileged } from '../../../core/privileged';
import { requireIdentifiedGuard } from '../../guards/server/operations';
import {
  awayDeliveryDecisionSchema,
  decisionSchema,
  deliveryInputSchema,
  overrideDecisionSchema,
  uuid,
  type DeliveryEntry,
} from '../schemas/delivery';
import {
  currentGuardId,
  getContext,
  parseInput,
  privilegedRpc,
  rpc,
} from './service-helpers';
import { getDeliveryCustodyState } from './custody-access';

export async function createDeliveryEntry(input: unknown, requestId: string) {
  const { context, societyId } = await getContext('delivery:create', true);
  const parsed = parseInput(deliveryInputSchema, input);
  const guardId = await currentGuardId(context, parsed.guardId);
  if (parsed.photoPath) {
    await verifyFileAttachment(context, {
      bucket: 'delivery-photos',
      contentTypes: ['image/jpeg', 'image/png'],
      maxBytes: 5 * 1024 * 1024,
      ownerPath: `${societyId}/${parsed.unitId}/deliveries`,
      path: parsed.photoPath,
      societyId,
    });
  }
  if ((await getDeliveryCustodyState()).cutoverAt) {
    return privilegedRpc(
      retryOnceOnDuplicate(() =>
        runDeliveryCustodyPrivileged<DeliveryEntry>(
          'delivery_custody_create_entry',
          {
            p_actor_id: context.userId,
            p_society_id: societyId,
            p_unit_id: parsed.unitId,
            p_guard_id: guardId,
            p_company: parsed.company,
            p_delivery_person: parsed.deliveryPerson,
            p_delivery_type: parsed.deliveryType,
            p_photo_path: parsed.photoPath,
            p_client_request_id: parsed.clientRequestId,
            p_request_id: requestId,
          },
        ),
      ),
      'Could not create the delivery entry.',
    );
  }
  return privilegedRpc(
    retryOnceOnDuplicate(() =>
      createDeliveryEntryPrivileged<DeliveryEntry>({
        p_actor_id: context.userId,
        p_society_id: societyId,
        p_unit_id: parsed.unitId,
        p_guard_id: guardId,
        p_company: parsed.company,
        p_delivery_person: parsed.deliveryPerson,
        p_delivery_type: parsed.deliveryType,
        p_photo_path: parsed.photoPath,
        p_client_request_id: parsed.clientRequestId,
        p_request_id: requestId,
      }),
    ),
    'Could not create the delivery entry.',
  );
}

export async function respondToDelivery(
  entryId: string,
  decision: unknown,
  requestId: string,
) {
  const { context } = await getContext('delivery:respond', true);
  const parsedId = uuid.safeParse(entryId);
  const parsedDecision = decisionSchema.safeParse(decision);
  if (!parsedId.success || !parsedDecision.success) {
    throw new ValidationError({ form: 'Choose a delivery and response.' });
  }
  if ((await getDeliveryCustodyState()).cutoverAt) {
    return rpc<DeliveryEntry>(
      context,
      'delivery_custody_respond',
      {
        p_entry_id: parsedId.data,
        p_decision: parsedDecision.data,
        p_request_id: requestId,
      },
      'Could not record the delivery response.',
    );
  }
  return rpc<DeliveryEntry>(
    context,
    'delivery_respond',
    {
      p_entry_id: parsedId.data,
      p_decision: parsedDecision.data,
      p_request_id: requestId,
    },
    'Could not record the delivery response.',
  );
}

export async function respondToAwayDelivery(
  entryId: string,
  decision: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext('delivery:respond', true);
  const parsedId = uuid.safeParse(entryId);
  const parsedDecision = awayDeliveryDecisionSchema.safeParse(decision);
  if (!parsedId.success || !parsedDecision.success) {
    throw new ValidationError({ form: 'Choose an Away delivery decision.' });
  }
  return rpc<DeliveryEntry>(
    context,
    'away_delivery_decide',
    {
      p_society_id: societyId,
      p_entry_id: parsedId.data,
      p_decision: parsedDecision.data,
      p_request_id: requestId,
    },
    'Could not record the Away delivery decision.',
  );
}

export async function overrideDelivery(
  entryId: string,
  decision: unknown,
  reason: string,
  requestId: string,
) {
  const { context } = await getContext('delivery:override', true);
  const guard = await requireIdentifiedGuard();
  const parsedId = uuid.safeParse(entryId);
  const parsedDecision = overrideDecisionSchema.safeParse(decision);
  const parsedReason = z.string().trim().min(1).max(500).safeParse(reason);
  if (!parsedId.success || !parsedDecision.success || !parsedReason.success) {
    throw new ValidationError({
      form: 'Provide a delivery, decision, and reason.',
    });
  }
  if ((await getDeliveryCustodyState()).cutoverAt) {
    return privilegedRpc(
      runDeliveryCustodyPrivileged<DeliveryEntry>('delivery_custody_override', {
        p_actor_id: context.userId,
        p_entry_id: parsedId.data,
        p_guard_id: guard.id,
        p_decision: parsedDecision.data,
        p_reason: parsedReason.data,
        p_request_id: requestId,
      }),
      'Could not override the delivery request.',
    );
  }
  return privilegedRpc(
    overrideDeliveryPrivileged<DeliveryEntry>({
      p_actor_id: context.userId,
      p_entry_id: parsedId.data,
      p_guard_id: guard.id,
      p_decision: parsedDecision.data,
      p_reason: parsedReason.data,
      p_request_id: requestId,
    }),
    'Could not override the delivery request.',
  );
}

export async function markDeliveryCollected(
  entryId: string,
  requestId: string,
) {
  const parsedId = uuid.safeParse(entryId);
  if (!parsedId.success) {
    throw new ValidationError({ entryId: 'Choose a delivery.' });
  }
  const { context } = await getContext('delivery:collect', true);
  if (context.roles.includes('guard')) {
    const guard = await requireIdentifiedGuard();
    return privilegedRpc(
      collectDeliveryAsGuardPrivileged<DeliveryEntry>({
        p_actor_id: context.userId,
        p_entry_id: parsedId.data,
        p_guard_id: guard.id,
        p_request_id: requestId,
      }),
      'Could not mark the delivery collected.',
    );
  }
  return rpc<DeliveryEntry>(
    context,
    'delivery_mark_collected_resident',
    { p_entry_id: parsedId.data, p_request_id: requestId },
    'Could not mark the delivery collected.',
  );
}
