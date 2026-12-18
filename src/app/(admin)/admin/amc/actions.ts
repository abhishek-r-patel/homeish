// Run authorized AMC contract, visit and service-request linkage mutations.
'use server';
import { revalidatePath } from 'next/cache';
import { runServerAction } from '@/core/actions/server-action';
import {
  saveAmcExpirySettings,
  saveAmcContract,
  saveAmcSchedule,
  saveAmcVisit,
  linkRequestToAmc,
} from '@/modules/amc/server/operations';
import {
  confirmAmcServicePlan,
  previewAmcServicePlan,
  recordAmcServiceVisit,
  reviewAmcServiceAttempt,
  reassignAmcServiceAttempt,
  reviseAmcServicePlan,
} from '@/modules/amc/server/service-plans';
import { ValidationError } from '@/core/errors';

function input(form: FormData): unknown {
  const raw = form.get('input');
  if (typeof raw !== 'string')
    throw new ValidationError({ form: 'Missing AMC details.' });
  try {
    return JSON.parse(raw);
  } catch {
    throw new ValidationError({ form: 'Invalid AMC details.' });
  }
}
export async function saveAmcExpirySettingsAction(form: FormData) {
  return runServerAction('/admin/amc', async (id) => {
    await saveAmcExpirySettings(input(form), id);
    revalidatePath('/admin/amc');
    return 'AMC expiry windows saved.';
  });
}
export async function saveAmcContractAction(form: FormData) {
  return runServerAction('/admin/amc', async (id) => {
    await saveAmcContract(input(form), id);
    return 'AMC contract saved.';
  });
}
export async function saveAmcScheduleAction(form: FormData) {
  return runServerAction('/admin/amc', async (id) => {
    await saveAmcSchedule(input(form), id);
    return 'Service schedule saved.';
  });
}

export async function confirmAmcServicePlanAction(form: FormData) {
  return runServerAction('amc.service_plan_confirm', async (requestId) => ({
    data: await confirmAmcServicePlan(input(form), requestId),
    message: 'The fixed service plan was confirmed.',
  }));
}

export async function previewAmcServicePlanAction(form: FormData) {
  return runServerAction('amc.service_plan_preview', async (requestId) => ({
    data: await previewAmcServicePlan(input(form), requestId),
  }));
}

export async function reviseAmcServicePlanAction(form: FormData) {
  return runServerAction('amc.service_plan_revise', async (requestId) => ({
    data: await reviseAmcServicePlan(input(form), requestId),
    message: 'Future fixed service rounds were revised.',
  }));
}

export async function recordAmcServiceVisitAction(form: FormData) {
  return runServerAction('amc.service_visit_record', async (requestId) => ({
    data: await recordAmcServiceVisit(input(form), requestId),
    message: 'The shared service report and stop attempts were saved.',
  }));
}

export async function reviewAmcServiceAttemptAction(form: FormData) {
  return runServerAction('amc.service_attempt_review', async (requestId) => ({
    data: await reviewAmcServiceAttempt(input(form), requestId),
    message: 'The stop result was saved.',
  }));
}

export async function reassignAmcServiceAttemptAction(form: FormData) {
  return runServerAction('amc.service_attempt_reassign', async (requestId) => ({
    data: await reassignAmcServiceAttempt(input(form), requestId),
    message: 'The service follow-up was reassigned.',
  }));
}
export async function saveAmcVisitAction(form: FormData) {
  return runServerAction('/admin/amc', async (id) => {
    await saveAmcVisit(input(form), id);
    return 'Service visit saved.';
  });
}
export async function linkAmcRequestAction(form: FormData) {
  return runServerAction('/admin/requests', async (id) => {
    await linkRequestToAmc(input(form), id);
    return 'AMC request link saved.';
  });
}
