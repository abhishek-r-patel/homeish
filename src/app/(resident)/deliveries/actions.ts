// Handle resident delivery decisions, collection, preferences and expected deliveries.
'use server';

import { revalidatePath } from 'next/cache';
import { runServerAction } from '@/core/actions/server-action';
import {
  cancelDeliveryPreAnnouncement,
  cancelDeliveryDisposal,
  cancelDeliveryReturn,
  decideDeliveryDamage,
  getDeliverySocietyTimezone,
  markDeliveryCollected,
  preAnnounceDelivery,
  replaceDeliveryPickupNumber,
  recordDeliveryPickupShare,
  reportDeliveryIssue,
  requestDeliveryDisposal,
  requestDeliveryReturn,
  respondToDelivery,
  respondToAwayDelivery,
  setDeliveryPreference,
  setDeliveryHelperWindow,
} from '@/modules/delivery/server/operations';
import { localTimeToIso } from '@/lib/local-time';

function value(formData: FormData, key: string) {
  const result = formData.get(key);
  return typeof result === 'string' ? result : '';
}

export async function respondToDeliveryAction(formData: FormData) {
  return runServerAction('delivery.respond', async (requestId) => {
    await respondToDelivery(
      value(formData, 'entryId'),
      value(formData, 'decision'),
      requestId,
    );
    revalidatePath('/deliveries');
    revalidatePath('/guard/deliveries');
    revalidatePath('/admin/deliveries');
    return 'Your delivery response was recorded.';
  });
}

export async function respondToAwayDeliveryAction(formData: FormData) {
  return runServerAction('away.delivery.respond', async (requestId) => {
    await respondToAwayDelivery(
      value(formData, 'entryId'),
      value(formData, 'decision'),
      requestId,
    );
    revalidatePath('/deliveries');
    revalidatePath('/guard/deliveries');
    revalidatePath('/admin/deliveries');
    return 'Your Away delivery decision was recorded.';
  });
}

export async function collectDeliveryAction(formData: FormData) {
  return runServerAction('delivery.collect', async (requestId) => {
    await markDeliveryCollected(value(formData, 'entryId'), requestId);
    revalidatePath('/deliveries');
    revalidatePath('/guard/deliveries');
    revalidatePath('/admin/deliveries');
    return 'Delivery marked as collected.';
  });
}

export async function setDeliveryPreferenceAction(formData: FormData) {
  return runServerAction('delivery.preference.update', async (requestId) => {
    await setDeliveryPreference(
      value(formData, 'unitId'),
      value(formData, 'rule'),
      requestId,
    );
    revalidatePath('/deliveries');
    return 'Delivery preference saved.';
  });
}

export async function preAnnounceDeliveryAction(formData: FormData) {
  return runServerAction('delivery.pre_announce.create', async (requestId) => {
    const timezone = await getDeliverySocietyTimezone();
    await preAnnounceDelivery(
      {
        unitId: value(formData, 'unitId'),
        platform: value(formData, 'platform'),
        expectedFrom: localTimeToIso(value(formData, 'expectedFrom'), timezone),
        expectedTo: localTimeToIso(value(formData, 'expectedTo'), timezone),
        clientRequestId: value(formData, 'clientRequestId'),
      },
      requestId,
    );
    revalidatePath('/deliveries');
    revalidatePath('/guard/deliveries');
    return 'Expected delivery saved. The gate can see it.';
  });
}

export async function cancelDeliveryPreAnnouncementAction(formData: FormData) {
  return runServerAction('delivery.pre_announce.cancel', async (requestId) => {
    await cancelDeliveryPreAnnouncement(
      value(formData, 'announcementId'),
      requestId,
    );
    revalidatePath('/deliveries');
    revalidatePath('/guard/deliveries');
    return 'Expected delivery cancelled.';
  });
}

export async function replaceDeliveryPickupNumberAction(formData: FormData) {
  return runServerAction('delivery.replaceNumber', async (requestId) => {
    await replaceDeliveryPickupNumber(value(formData, 'entryId'), requestId);
    revalidatePath('/deliveries');
    return 'Pickup number replaced for every eligible household member.';
  });
}

export async function setDeliveryHelperWindowAction(formData: FormData) {
  return runServerAction('delivery.setHelper', async (requestId) => {
    await setDeliveryHelperWindow(
      {
        entryId: value(formData, 'entryId'),
        endsAt: value(formData, 'endsAt') || null,
        clientRequestId: value(formData, 'clientRequestId'),
      },
      requestId,
    );
    revalidatePath('/deliveries');
    return 'Helper pickup access updated and the number was replaced.';
  });
}

export async function recordDeliveryPickupShareAction(formData: FormData) {
  return runServerAction('delivery.sharePickup', async (requestId) => {
    await recordDeliveryPickupShare(
      value(formData, 'entryId'),
      value(formData, 'channel') === 'native' ? 'native' : 'copy',
      requestId,
    );
    return 'Pickup sharing recorded.';
  });
}

export async function decideDeliveryDamageAction(formData: FormData) {
  return runServerAction('delivery.decideDamage', async (requestId) => {
    await decideDeliveryDamage(
      value(formData, 'caseId'),
      value(formData, 'decision') === 'return' ? 'return' : 'keep',
      requestId,
    );
    revalidatePath('/deliveries');
    revalidatePath('/guard/deliveries');
    return 'Damage decision recorded.';
  });
}

export async function requestDeliveryReturnAction(formData: FormData) {
  return runServerAction('delivery.requestReturn', async (requestId) => {
    await requestDeliveryReturn(
      {
        entryId: value(formData, 'entryId'),
        reason: value(formData, 'reason'),
        clientRequestId: value(formData, 'clientRequestId'),
      },
      requestId,
    );
    revalidatePath('/deliveries');
    revalidatePath('/guard/deliveries');
    return 'Pickup is blocked while the parcel return is arranged.';
  });
}

export async function cancelDeliveryReturnAction(formData: FormData) {
  return runServerAction('delivery.cancelReturn', async (requestId) => {
    await cancelDeliveryReturn(
      value(formData, 'caseId'),
      formData.get('keepConfirmed') === 'on',
      requestId,
    );
    revalidatePath('/deliveries');
    return 'Return request cancelled.';
  });
}

export async function requestDeliveryDisposalAction(formData: FormData) {
  return runServerAction('delivery.requestDisposal', async (requestId) => {
    await requestDeliveryDisposal(
      {
        entryId: value(formData, 'entryId'),
        reason: value(formData, 'reason'),
        clientRequestId: value(formData, 'clientRequestId'),
      },
      requestId,
    );
    revalidatePath('/deliveries');
    revalidatePath('/guard/deliveries');
    return 'Disposal requested. A guard must confirm actual disposal separately.';
  });
}

export async function cancelDeliveryDisposalAction(formData: FormData) {
  return runServerAction('delivery.cancelDisposal', async (requestId) => {
    await cancelDeliveryDisposal(value(formData, 'caseId'), requestId);
    revalidatePath('/deliveries');
    return 'Disposal request cancelled.';
  });
}

export async function reportDeliveryIssueAction(formData: FormData) {
  return runServerAction('delivery.reportIssue', async (requestId) => {
    await reportDeliveryIssue(
      value(formData, 'entryId'),
      value(formData, 'kind') === 'loss' ? 'loss' : 'issue',
      value(formData, 'reason'),
      requestId,
    );
    revalidatePath('/deliveries');
    revalidatePath('/admin/deliveries');
    return 'Problem reported for investigation.';
  });
}
