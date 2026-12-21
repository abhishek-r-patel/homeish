// Save the resident's bounded gate flags and flat-history sharing.
'use server';
import { revalidatePath } from 'next/cache';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import { flagGateActivity } from '@/core/gate-activity/corrections';
import { createGateShare, revokeGateShare } from '@/core/gate-activity/sharing';

export async function flagGateActivityAction(formData: FormData) {
  return runServerAction('/gate-activity', async (requestId) => ({
    data: await flagGateActivity(readModuleActionInput(formData), requestId),
    message: 'Gate fact sent for independent admin review.',
  }));
}

export async function createGateShareAction(formData: FormData) {
  return runServerAction('/gate-activity', async (requestId) => ({
    data: await createGateShare(readModuleActionInput(formData), requestId),
    message: 'Earlier flat activity shared with the named adult.',
  }));
}

export async function revokeGateShareAction(formData: FormData) {
  return runServerAction('/gate-activity', async (requestId) => {
    await revokeGateShare(readModuleActionInput(formData), requestId);
    revalidatePath('/gate-activity');
    return 'Earlier flat activity access revoked immediately.';
  });
}
