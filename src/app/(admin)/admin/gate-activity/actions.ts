// Append independent admin decisions for disputed gate facts.
'use server';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import { decideGateCorrection } from '@/core/gate-activity/corrections';
import { revalidatePath } from 'next/cache';
import { saveGateReportPreference } from '@/core/gate-activity/reports';

export async function decideGateCorrectionAction(formData: FormData) {
  return runServerAction('/admin/gate-activity', async (requestId) => {
    await decideGateCorrection(readModuleActionInput(formData), requestId);
    revalidatePath('/admin/gate-activity');
    return 'Gate correction decision saved without changing the source fact.';
  });
}

export async function saveGateReportPreferenceAction(formData: FormData) {
  return runServerAction('/admin/gate-activity', async (requestId) => {
    await saveGateReportPreference(readModuleActionInput(formData), requestId);
    revalidatePath('/admin/gate-activity');
    return 'Monday gate summary preference saved.';
  });
}
