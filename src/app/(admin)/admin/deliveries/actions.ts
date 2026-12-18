// Save delivery module settings through the shared server-action boundary.
'use server';

import { revalidatePath } from 'next/cache';
import { runServerAction } from '@/core/actions/server-action';
import {
  activateDeliveryCustody,
  archiveDeliveryLocation,
  assignDeliveryCase,
  recordDeliveryFollowUp,
  resolveDeliveryCase,
  saveDeliveryLocation,
  updateDeliverySettings,
} from '@/modules/delivery/server/operations';
import { getContext, rpc } from '@/modules/delivery/server/service-helpers';

function value(formData: FormData, key: string) {
  const result = formData.get(key);
  return typeof result === 'string' ? result : '';
}

export async function updateDeliverySettingsAction(formData: FormData) {
  return runServerAction('delivery.settings.update', async (requestId) => {
    await updateDeliverySettings(
      {
        response_timeout_minutes: Number(
          value(formData, 'responseTimeoutMinutes'),
        ),
        uncollected_days: Number(value(formData, 'uncollectedDays')),
        leave_at_gate_enabled: formData.get('leaveAtGateEnabled') === 'on',
      },
      requestId,
    );
    const { context, societyId } = await getContext(
      'delivery:settings:manage',
      true,
    );
    await rpc(
      context,
      'delivery_custody_settings_update',
      {
        p_society_id: societyId,
        p_settings: {
          multiple_desks_enabled: formData.get('multipleDesksEnabled') === 'on',
          later_damage_photo_enabled:
            formData.get('laterDamagePhotoEnabled') === 'on',
        },
        p_request_id: requestId,
      },
      'Could not update delivery custody settings.',
    );
    revalidatePath('/admin/deliveries');
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    return 'Delivery settings saved.';
  });
}

export async function activateDeliveryCustodyAction() {
  return runServerAction('delivery.custody.activate', async (requestId) => {
    await activateDeliveryCustody(requestId);
    revalidatePath('/admin/deliveries');
    revalidatePath('/guard/deliveries');
    revalidatePath('/deliveries');
    return 'Parcel custody activated for this society.';
  });
}

export async function saveDeliveryLocationAction(formData: FormData) {
  return runServerAction('delivery.saveLocation', async (requestId) => {
    await saveDeliveryLocation(
      {
        deskId: value(formData, 'deskId') || null,
        shelfId: value(formData, 'shelfId') || null,
        name: value(formData, 'name'),
        expectedVersion: value(formData, 'expectedVersion')
          ? Number(value(formData, 'expectedVersion'))
          : null,
      },
      requestId,
    );
    revalidatePath('/admin/deliveries');
    revalidatePath('/guard/deliveries');
    return 'Delivery location saved.';
  });
}

export async function archiveDeliveryLocationAction(formData: FormData) {
  return runServerAction('delivery.archiveLocation', async (requestId) => {
    await archiveDeliveryLocation(
      value(formData, 'deskId'),
      value(formData, 'shelfId') || null,
      requestId,
    );
    revalidatePath('/admin/deliveries');
    revalidatePath('/guard/deliveries');
    return 'Delivery location archived.';
  });
}

export async function assignDeliveryCaseAction(formData: FormData) {
  return runServerAction('delivery.assignCase', async (requestId) => {
    await assignDeliveryCase(
      {
        caseId: value(formData, 'caseId'),
        adminId: value(formData, 'adminId'),
        expectedVersion: Number(value(formData, 'expectedVersion')),
      },
      requestId,
    );
    revalidatePath('/admin/deliveries');
    return 'Delivery case assigned.';
  });
}

export async function recordDeliveryFollowUpAction(formData: FormData) {
  return runServerAction('delivery.recordFollowUp', async (requestId) => {
    await recordDeliveryFollowUp(
      {
        caseId: value(formData, 'caseId'),
        text: value(formData, 'text'),
        expectedVersion: Number(value(formData, 'expectedVersion')),
      },
      requestId,
    );
    revalidatePath('/admin/deliveries');
    return 'Delivery follow-up recorded.';
  });
}

export async function resolveDeliveryCaseAction(formData: FormData) {
  return runServerAction('delivery.resolveCase', async (requestId) => {
    await resolveDeliveryCase(
      {
        caseId: value(formData, 'caseId'),
        findings: value(formData, 'findings'),
        outcome: value(formData, 'outcome'),
        expectedVersion: Number(value(formData, 'expectedVersion')),
      },
      requestId,
    );
    revalidatePath('/admin/deliveries');
    revalidatePath('/deliveries');
    return 'Delivery case resolved.';
  });
}
