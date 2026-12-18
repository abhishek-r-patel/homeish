// Run P69 Duty setup and workflow mutations through validated server actions.
'use server';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import {
  changeDuty,
  createDutyException,
  createOrUpdateDuty,
  previewDutyDates,
  refreshDutySchedule,
  saveDutyConnection,
  updateDutySettings,
  previewDutySourceMatches,
} from '@/core/duties/operations';
import {
  lockDutyGuardAccess,
  unlockDutyGuardAccess,
} from '@/core/duties/guard-access';
import { prepareDutyProof, verifyDutyProof } from '@/core/duties/evidence';

export async function saveDutySettingsAction(form: FormData) {
  return runServerAction('/admin/duties', async (requestId) => ({
    message: 'Duties settings saved.',
    data: await updateDutySettings(readModuleActionInput(form), requestId),
  }));
}

export async function previewDutyScheduleAction(form: FormData) {
  return runServerAction('/admin/duties', async (requestId) => ({
    message: 'Preview ready.',
    data: await previewDutyDates(readModuleActionInput(form), requestId),
  }));
}

export async function saveDutySeriesAction(form: FormData) {
  return runServerAction('/admin/duties', async (requestId) => ({
    message: 'Duty saved. Only future unstarted work changes.',
    data: await createOrUpdateDuty(readModuleActionInput(form), requestId),
  }));
}

export async function saveDutyExceptionAction(form: FormData) {
  return runServerAction('/admin/duties', async (requestId) => ({
    message: 'Calendar exception saved.',
    data: await createDutyException(readModuleActionInput(form), requestId),
  }));
}

export async function saveDutyConnectionAction(form: FormData) {
  return runServerAction('/admin/duties', async (requestId) => ({
    message: 'Duty connection saved.',
    data: await saveDutyConnection(readModuleActionInput(form), requestId),
  }));
}

export async function refreshDutiesAction() {
  return runServerAction('/admin/duties', async (requestId) => ({
    message: 'Duties refreshed.',
    data: await refreshDutySchedule(requestId),
  }));
}

export async function changeDutyAction(form: FormData) {
  return runServerAction('/admin/duties', async (requestId) => ({
    message: 'Duty updated.',
    data: await changeDuty(readModuleActionInput(form), requestId),
  }));
}

export async function unlockDutyGuardAction(form: FormData) {
  return runServerAction('/guard/duties', async (requestId) => ({
    message: 'Duties unlocked.',
    data: await unlockDutyGuardAccess(readModuleActionInput(form), requestId),
  }));
}

export async function lockDutyGuardAction() {
  return runServerAction('/guard/duties', async (requestId) => ({
    message: 'Duties locked.',
    data: await lockDutyGuardAccess(requestId),
  }));
}

export async function previewDutySourceMatchesAction(form: FormData) {
  return runServerAction('/admin/duties', async (requestId) => ({
    data: await previewDutySourceMatches(
      readModuleActionInput(form),
      requestId,
    ),
  }));
}

export async function prepareDutyProofAction(form: FormData) {
  return runServerAction('/duties', async (requestId) => ({
    data: await prepareDutyProof(readModuleActionInput(form), requestId),
  }));
}

export async function verifyDutyProofAction(form: FormData) {
  return runServerAction('/duties', async (requestId) => ({
    data: await verifyDutyProof(readModuleActionInput(form), requestId),
  }));
}
