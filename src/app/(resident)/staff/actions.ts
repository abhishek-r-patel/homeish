// Handle resident staff registration and unit-scoped day blocks.
'use server';

import { revalidatePath } from 'next/cache';
import { runServerAction } from '@/core/actions/server-action';
import { registerDomesticStaff } from '@/modules/staff/server/management-operations';
import { blockStaffForToday } from '@/modules/staff/server/attendance-operations';
import {
  endHouseholdPeriod,
  flagStaffGateError,
  markStaffGateDays,
  pauseHouseholdPeriod,
  saveHouseholdPeriod,
  setStaffServiceDay,
} from '@/modules/staff/server/household';

function parseInput(formData: FormData): unknown {
  const raw = formData.get('input');
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function registerDomesticStaffAction(formData: FormData) {
  return runServerAction('staff.registerDomestic', async (requestId) => {
    const result = await registerDomesticStaff(parseInput(formData), requestId);
    revalidatePath('/staff');
    revalidatePath('/admin/staff');
    revalidatePath('/guard/staff');
    return {
      data: result,
      message: result.message,
    };
  });
}

export async function blockStaffForTodayAction(formData: FormData) {
  return runServerAction('staff.blockToday', async (requestId) => {
    await blockStaffForToday(parseInput(formData), requestId);
    revalidatePath('/staff');
    revalidatePath('/guard/staff');
    return 'This staff member is blocked at your unit for today.';
  });
}

export async function saveStaffPeriodAction(formData: FormData) {
  return runServerAction('staff.savePeriod', async (requestId) => {
    await saveHouseholdPeriod(parseInput(formData), requestId);
    revalidatePath('/staff');
    revalidatePath('/guard/staff');
    return 'Household helper arrangement saved.';
  });
}

export async function pauseStaffPeriodAction(formData: FormData) {
  return runServerAction('staff.pausePeriod', async (requestId) => {
    await pauseHouseholdPeriod(parseInput(formData), requestId);
    revalidatePath('/staff');
    revalidatePath('/guard/staff');
    return 'Household helper access paused.';
  });
}

export async function endStaffPeriodAction(formData: FormData) {
  return runServerAction('staff.endPeriod', async (requestId) => {
    await endHouseholdPeriod(parseInput(formData), requestId);
    revalidatePath('/staff');
    revalidatePath('/guard/staff');
    return 'Household helper arrangement ended for this flat.';
  });
}

export async function markStaffGateDaysAction(formData: FormData) {
  return runServerAction('staff.markGateDays', async (requestId) => {
    const count = await markStaffGateDays(parseInput(formData), requestId);
    revalidatePath('/staff');
    return { data: count, message: 'Selected gate days marked as Visited.' };
  });
}

export async function setStaffServiceDayAction(formData: FormData) {
  return runServerAction('staff.setServiceDay', async (requestId) => {
    await setStaffServiceDay(parseInput(formData), requestId);
    revalidatePath('/staff');
    return 'Flat service day saved.';
  });
}

export async function flagStaffGateErrorAction(formData: FormData) {
  return runServerAction('staff.flagGateError', async (requestId) => {
    const id = await flagStaffGateError(parseInput(formData), requestId);
    revalidatePath('/staff');
    revalidatePath('/admin/staff');
    return { data: id, message: 'Gate entry error reported for review.' };
  });
}
