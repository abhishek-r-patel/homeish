// Rotate or disable the society join code through audited database functions.
'use server';

import { revalidatePath } from 'next/cache';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import {
  disableJoinCode,
  rotateJoinCode,
  updateHindiAvailability,
} from '@/core/society/operations';
import { saveManagingBodyName } from '@/modules/tenancy/server/workspace-settings';
import {
  assignPrivacyCase,
  createExitRelease,
  createPreservationHold,
  extendPreservationHold,
  decidePrivacyCase,
  recordExitDrill,
  prepareExitInventory,
  recheckExitInventory,
  replaceExitCustodian,
  respondPrivacyNomination,
  revokeExitRelease,
  recordExitReceipt,
  saveExitRequest,
} from '@/core/toolkit/privacy-exit';
import { setAwaySettings } from '@/core/away/operations';

export async function rotateJoinCodeAction() {
  return runServerAction<string>(
    'society.rotateJoinCode',
    async (requestId) => {
      const joinCode = await rotateJoinCode(requestId);
      revalidatePath('/admin/settings');
      return { message: 'A new society join code is active.', data: joinCode };
    },
  );
}

export async function disableJoinCodeAction() {
  return runServerAction('society.disableJoinCode', async (requestId) => {
    await disableJoinCode(requestId);
    revalidatePath('/admin/settings');
    return 'Society self-registration is disabled.';
  });
}

export async function updateHindiAvailabilityAction(formData: FormData) {
  return runServerAction(
    'society.updateHindiAvailability',
    async (requestId) => {
      const settings = await updateHindiAvailability(
        {
          hindiAvailable: formData.get('hindiAvailable'),
          expectedVersion: formData.get('expectedVersion'),
        },
        requestId,
      );
      revalidatePath('/admin/settings');
      return { message: 'Language settings saved.', data: settings };
    },
  );
}

export async function saveManagingBodyNameAction(formData: FormData) {
  return runServerAction('society.updateManagingBodyName', async () => {
    await saveManagingBodyName(formData.get('name'));
    revalidatePath('/admin/settings');
    revalidatePath('/admin');
    return 'Managing-body name saved.';
  });
}

export async function createPreservationHoldAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => ({
    data: await createPreservationHold(
      readModuleActionInput(formData),
      requestId,
    ),
    message: 'One-record preservation hold saved.',
  }));
}

export async function extendPreservationHoldAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => {
    await extendPreservationHold(readModuleActionInput(formData), requestId);
    return 'Preservation hold extended once within the 180-day limit.';
  });
}

export async function decidePrivacyCaseAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => {
    await decidePrivacyCase(readModuleActionInput(formData), requestId);
    return 'Private case decision saved.';
  });
}

export async function assignPrivacyCaseAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => ({
    data: await assignPrivacyCase(readModuleActionInput(formData), requestId),
    message: 'Private reviewer assigned to this case.',
  }));
}

export async function respondPrivacyNominationAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => {
    await respondPrivacyNomination(readModuleActionInput(formData), requestId);
    return 'Private reviewer nomination response saved for this case.';
  });
}

export async function saveExitRequestAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => ({
    data: await saveExitRequest(readModuleActionInput(formData), requestId),
    message: 'Society-copy authority saved after identity reconfirmation.',
  }));
}

export async function createExitReleaseAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => ({
    data: await createExitRelease(readModuleActionInput(formData), requestId),
    message: 'Private seven-day release created from the verified inventory.',
  }));
}

export async function prepareExitInventoryAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => ({
    data: await prepareExitInventory(
      readModuleActionInput(formData),
      requestId,
    ),
    message: 'Checked source inventory saved.',
  }));
}

export async function recheckExitInventoryAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => ({
    data: await recheckExitInventory(
      readModuleActionInput(formData),
      requestId,
    ),
    message: 'Inventory versions and checksums rechecked.',
  }));
}

export async function revokeExitReleaseAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => {
    await revokeExitRelease(readModuleActionInput(formData), requestId);
    return 'Private release revoked.';
  });
}

export async function recordExitReceiptAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => ({
    data: await recordExitReceipt(readModuleActionInput(formData), requestId),
    message: 'Offline receipt recorded without deleting records.',
  }));
}

export async function replaceExitCustodianAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => {
    await replaceExitCustodian(readModuleActionInput(formData), requestId);
    return 'Society-copy custodian replaced and prior live releases revoked.';
  });
}

export async function recordExitDrillAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => ({
    data: await recordExitDrill(readModuleActionInput(formData), requestId),
    message: 'Synthetic export drill recorded.',
  }));
}

export async function setAwaySettingsAction(formData: FormData) {
  return runServerAction('/admin/settings', async (requestId) => {
    await setAwaySettings(readModuleActionInput(formData), requestId);
    revalidatePath('/admin/settings');
    return 'Away Mode setting saved.';
  });
}
