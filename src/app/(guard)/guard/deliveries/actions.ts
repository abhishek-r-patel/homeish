// Keep guard delivery mutations behind the shared server-action boundary.
'use server';

import { revalidatePath } from 'next/cache';
import { runServerAction } from '@/core/actions/server-action';
import {
  addDeliveryCountExtra,
  checkDeliveryCountLine,
  attachDeliveryDamage,
  confirmDeliveryDisposal,
  confirmDeliveryPickup,
  createDeliveryEntry,
  markDeliveryCollected,
  moveDelivery,
  handBackDelivery,
  overrideDelivery,
  receiveDelivery,
  refuseDelivery,
  signDeliveryCount,
  startDeliveryCount,
  verifyDeliveryPickup,
} from '@/modules/delivery/server/operations';

function value(formData: FormData, key: string) {
  const result = formData.get(key);
  return typeof result === 'string' ? result : '';
}

export async function createDeliveryEntryAction(formData: FormData) {
  return runServerAction('delivery.createEntry', async (requestId) => {
    const result = await createDeliveryEntry(
      {
        unitId: value(formData, 'unitId'),
        company: value(formData, 'company'),
        deliveryPerson: value(formData, 'deliveryPerson') || null,
        deliveryType: value(formData, 'deliveryType'),
        photoPath: value(formData, 'photoPath') || null,
        clientRequestId: value(formData, 'clientRequestId'),
      },
      requestId,
    );
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    revalidatePath('/admin/deliveries');
    return {
      message:
        result.status === 'pending_response'
          ? 'Resident notified.'
          : 'Delivery preference applied.',
      data: result.id,
    };
  });
}

export async function collectDeliveryAsGuardAction(formData: FormData) {
  return runServerAction('delivery.collect.guard', async (requestId) => {
    await markDeliveryCollected(value(formData, 'entryId'), requestId);
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    revalidatePath('/admin/deliveries');
    return 'Delivery marked as collected.';
  });
}

export async function overrideDeliveryAction(formData: FormData) {
  return runServerAction('delivery.override', async (requestId) => {
    await overrideDelivery(
      value(formData, 'entryId'),
      value(formData, 'decision'),
      value(formData, 'reason'),
      requestId,
    );
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    revalidatePath('/admin/deliveries');
    return 'Guard decision recorded and residents notified.';
  });
}

export async function receiveDeliveryAction(formData: FormData) {
  return runServerAction('delivery.receive', async (requestId) => {
    await receiveDelivery(
      {
        entryId: value(formData, 'entryId'),
        reference: value(formData, 'reference'),
        condition: value(formData, 'condition'),
        deskId: value(formData, 'deskId'),
        shelfId: value(formData, 'shelfId'),
        expectedVersion: Number(value(formData, 'expectedVersion')),
        clientRequestId: value(formData, 'clientRequestId'),
      },
      requestId,
    );
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    return 'Parcel receipt recorded. The household can now collect it.';
  });
}

export async function refuseDeliveryAction(formData: FormData) {
  return runServerAction('delivery.refuse', async (requestId) => {
    await refuseDelivery(
      value(formData, 'entryId'),
      value(formData, 'reason'),
      Number(value(formData, 'expectedVersion')),
      requestId,
    );
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    return 'Parcel refusal recorded.';
  });
}

export async function verifyDeliveryPickupAction(formData: FormData) {
  return runServerAction('delivery.verifyPickup', async (requestId) => {
    const result = await verifyDeliveryPickup(
      {
        deskId: value(formData, 'deskId'),
        unitId: value(formData, 'unitId'),
        number: value(formData, 'number'),
        entryId: value(formData, 'entryId') || null,
      },
      requestId,
    );
    return {
      message: 'Pickup verified. Hand over only after confirmation.',
      data: result,
    };
  });
}

export async function confirmDeliveryPickupAction(formData: FormData) {
  return runServerAction('delivery.confirmPickup', async (requestId) => {
    const result = await confirmDeliveryPickup(
      {
        handle: value(formData, 'handle'),
        referenceChecked: formData.get('referenceChecked') === 'on',
        collectorId: value(formData, 'collectorId') || null,
        otherName: value(formData, 'otherName') || null,
        clientRequestId: value(formData, 'clientRequestId'),
      },
      requestId,
    );
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    revalidatePath('/admin/deliveries');
    return { message: 'Parcel handoff recorded. Hand over now.', data: result };
  });
}

export async function moveDeliveryAction(formData: FormData) {
  return runServerAction('delivery.move', async (requestId) => {
    await moveDelivery(
      {
        entryId: value(formData, 'entryId'),
        shelfId: value(formData, 'shelfId'),
        expectedDeskId: value(formData, 'expectedDeskId'),
        expectedVersion: Number(value(formData, 'expectedVersion')),
      },
      requestId,
    );
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    return 'Parcel move recorded.';
  });
}

export async function startDeliveryCountAction(formData: FormData) {
  return runServerAction('delivery.startCount', async (requestId) => {
    const result = await startDeliveryCount(
      value(formData, 'deskId'),
      requestId,
    );
    revalidatePath('/guard/deliveries');
    return { message: 'Desk count started.', data: result };
  });
}

export async function checkDeliveryCountLineAction(formData: FormData) {
  return runServerAction('delivery.checkLine', async (requestId) => {
    await checkDeliveryCountLine(
      value(formData, 'lineId'),
      value(formData, 'result') === 'missing' ? 'missing' : 'found',
      value(formData, 'actualReference'),
      requestId,
    );
    revalidatePath('/guard/deliveries');
    return 'Count line saved.';
  });
}

export async function signDeliveryCountAction(formData: FormData) {
  return runServerAction('delivery.signCount', async (requestId) => {
    await signDeliveryCount(
      value(formData, 'countId'),
      Number(value(formData, 'expectedVersion')),
      requestId,
    );
    revalidatePath('/guard/deliveries');
    return 'Desk count signed.';
  });
}

export async function addDeliveryCountExtraAction(formData: FormData) {
  return runServerAction('delivery.addCountExtra', async (requestId) => {
    await addDeliveryCountExtra(
      value(formData, 'countId'),
      value(formData, 'reference'),
      requestId,
    );
    revalidatePath('/guard/deliveries');
    return 'Unexpected stock recorded for investigation.';
  });
}

export async function attachDeliveryDamageAction(formData: FormData) {
  return runServerAction('delivery.reportDamage', async (requestId) => {
    const result = await attachDeliveryDamage(
      {
        entryId: value(formData, 'entryId'),
        path: value(formData, 'path'),
        contentType: value(formData, 'contentType'),
        sizeBytes: Number(value(formData, 'sizeBytes')),
        expectedVersion: Number(value(formData, 'expectedVersion')),
      },
      requestId,
    );
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    return {
      message: 'Damage photo attached. The household must decide.',
      data: result,
    };
  });
}

export async function handBackDeliveryAction(formData: FormData) {
  return runServerAction('delivery.handBack', async (requestId) => {
    await handBackDelivery(
      {
        caseId: value(formData, 'caseId'),
        company: value(formData, 'company'),
        courierReference: value(formData, 'courierReference') || null,
        absenceReason: value(formData, 'absenceReason') || null,
        expectedVersion: Number(value(formData, 'expectedVersion')),
      },
      requestId,
    );
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    return 'Parcel handback recorded with a Homeish receipt.';
  });
}

export async function confirmDeliveryDisposalAction(formData: FormData) {
  return runServerAction('delivery.confirmDisposal', async (requestId) => {
    await confirmDeliveryDisposal(
      value(formData, 'caseId'),
      Number(value(formData, 'expectedVersion')),
      requestId,
    );
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    return 'Actual food or grocery disposal recorded.';
  });
}
