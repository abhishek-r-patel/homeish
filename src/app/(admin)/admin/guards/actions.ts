// Validate and authorize gate and guard settings at the server-action boundary.
'use server';

import { revalidatePath } from 'next/cache';
import { runServerAction } from '@/core/actions/server-action';
import {
  addGuard,
  setGuardPin,
  updateGateSettings,
  updateGuard,
} from '@/modules/guards/server/roster-operations';
import { saveGateContacts } from '@/modules/guards/server/operations';

export async function addGuardAction(formData: FormData) {
  return runServerAction('guards.add', async (requestId) => {
    await addGuard(formData, requestId);
    revalidatePath('/admin/guards');
    return 'Guard added.';
  });
}

export async function updateGuardAction(formData: FormData) {
  return runServerAction('guards.update', async (requestId) => {
    await updateGuard(formData, requestId);
    revalidatePath('/admin/guards');
    return 'Guard settings updated.';
  });
}

export async function setGuardPinAction(formData: FormData) {
  return runServerAction('guards.setPin', async (requestId) => {
    await setGuardPin(formData, requestId);
    revalidatePath('/admin/guards');
    return 'Guard PIN saved.';
  });
}

export async function updateGateSettingsAction(formData: FormData) {
  return runServerAction('society.updateGateSettings', async (requestId) => {
    await updateGateSettings(formData, requestId);
    revalidatePath('/admin/guards');
    revalidatePath('/guard');
    return 'Gate settings updated.';
  });
}

export async function saveGateContactsAction(formData: FormData) {
  return runServerAction('society.gateContacts.save', async (requestId) => {
    const contacts = [0, 1, 2].flatMap((index) => {
      const label = String(formData.get(`label-${index}`) ?? '').trim();
      const phone = String(formData.get(`phone-${index}`) ?? '').trim();
      if (!label && !phone) return [];
      return [{ label, phone, sort_order: index }];
    });
    await saveGateContacts(contacts, requestId);
    revalidatePath('/admin/guards');
    revalidatePath('/admin');
    revalidatePath('/home');
    revalidatePath('/visitors');
    revalidatePath('/housekeeping');
    return 'Gate numbers updated.';
  });
}
