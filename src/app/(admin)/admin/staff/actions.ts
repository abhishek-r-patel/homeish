// Handle administrator staff, approval, setting and shift mutations.
'use server';

import { revalidatePath } from 'next/cache';
import { runServerAction } from '@/core/actions/server-action';
import {
  deleteStaffNote,
  reviewStaffRegistration,
  saveStaff,
  saveStaffNote,
  updateStaffSettings,
} from '@/modules/staff/server/management-operations';
import { markSocietyStaffShift } from '@/modules/staff/server/attendance-operations';
import {
  proposeStaffCover,
  publishStaffRota,
  recordStaffRelief,
  recordStaffRest,
  saveStaffCoverageRule,
  saveStaffArea,
  saveStaffDelegation,
  linkStaffAccount,
  saveStaffCoverSettings,
  saveStaffPattern,
  saveStaffTeam,
  saveStaffTimeOff,
  confirmStaffCover,
  confirmNoStaffShifts,
} from '@/modules/staff/server/schedule';
import {
  markStaffShiftActual,
  raiseStaffDispute,
  correctStaffShift,
  decideStaffDispute,
  recordNoWorkExpected,
  reopenStaffMonth,
  signStaffMonth,
} from '@/modules/staff/server/statements';
import {
  resolveStaffGateError,
  saveVerificationReview,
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

function refreshStaff() {
  revalidatePath('/admin/staff');
  revalidatePath('/staff');
  revalidatePath('/guard/staff');
}

export async function saveStaffAction(formData: FormData) {
  return runServerAction('staff.save', async (requestId) => {
    const staffId = await saveStaff(parseInput(formData), requestId);
    refreshStaff();
    return { data: staffId, message: 'Staff details saved.' };
  });
}

export async function reviewStaffRegistrationAction(formData: FormData) {
  return runServerAction('staff.review', async (requestId) => {
    await reviewStaffRegistration(parseInput(formData), requestId);
    refreshStaff();
    return 'Staff registration reviewed.';
  });
}

export async function updateStaffSettingsAction(formData: FormData) {
  return runServerAction('staff.updateSettings', async (requestId) => {
    await updateStaffSettings(parseInput(formData), requestId);
    revalidatePath('/admin/staff');
    return 'Staff registration settings saved.';
  });
}

export async function markSocietyStaffShiftAction(formData: FormData) {
  return runServerAction('staff.markShift', async (requestId) => {
    await markSocietyStaffShift(parseInput(formData), requestId);
    revalidatePath('/admin/staff');
    return 'Society staff attendance saved.';
  });
}

export async function saveStaffNoteAction(formData: FormData) {
  return runServerAction('staff.notes.save', async (requestId) => {
    await saveStaffNote(parseInput(formData), requestId);
    revalidatePath('/admin/staff');
    return 'Staff note saved.';
  });
}

export async function deleteStaffNoteAction(formData: FormData) {
  return runServerAction('staff.notes.delete', async (requestId) => {
    await deleteStaffNote(parseInput(formData), requestId);
    revalidatePath('/admin/staff');
    return 'Staff note deleted.';
  });
}

export async function saveStaffCoverSettingsAction(formData: FormData) {
  return runServerAction('staff.updateSettings', async (requestId) => {
    await saveStaffCoverSettings(parseInput(formData), requestId);
    refreshStaff();
    return 'Staff cover settings saved.';
  });
}

export async function saveStaffTeamAction(formData: FormData) {
  return runServerAction('staff.assignTeams', async (requestId) => {
    await saveStaffTeam(parseInput(formData), requestId);
    refreshStaff();
    return 'Staff team saved.';
  });
}

export async function saveStaffAreaAction(formData: FormData) {
  return runServerAction('staff.assignTeams', async (requestId) => {
    await saveStaffArea(parseInput(formData), requestId);
    refreshStaff();
    return 'Work area saved.';
  });
}

export async function saveStaffDelegationAction(formData: FormData) {
  return runServerAction('staff.assignTeams', async (requestId) => {
    await saveStaffDelegation(parseInput(formData), requestId);
    refreshStaff();
    return 'Supervisor team scope saved.';
  });
}

export async function linkStaffAccountAction(formData: FormData) {
  return runServerAction('staff.linkAccount', async (requestId) => {
    await linkStaffAccount(parseInput(formData), requestId);
    refreshStaff();
    return 'Staff account link saved.';
  });
}

export async function saveStaffPatternAction(formData: FormData) {
  return runServerAction('staff.savePattern', async (requestId) => {
    await saveStaffPattern(parseInput(formData), requestId);
    refreshStaff();
    return 'Usual shift pattern saved.';
  });
}

export async function publishStaffRotaAction(formData: FormData) {
  return runServerAction('staff.publishWeek', async (requestId) => {
    await publishStaffRota(parseInput(formData), requestId);
    refreshStaff();
    return 'Staff week published.';
  });
}

export async function confirmNoStaffShiftsAction(formData: FormData) {
  return runServerAction('staff.saveRota', async (requestId) => {
    const count = await confirmNoStaffShifts(parseInput(formData), requestId);
    refreshStaff();
    return {
      data: count,
      message: 'No Shifts confirmed for the selected dates.',
    };
  });
}

export async function saveStaffTimeOffAction(formData: FormData) {
  return runServerAction('staff.timeOff', async (requestId) => {
    await saveStaffTimeOff(parseInput(formData), requestId);
    refreshStaff();
    return 'Staff time off saved.';
  });
}

export async function recordStaffRestAction(formData: FormData) {
  return runServerAction('staff.timeOff', async (requestId) => {
    await recordStaffRest(parseInput(formData), requestId);
    refreshStaff();
    return 'Actual weekly rest recorded.';
  });
}

export async function proposeStaffCoverAction(formData: FormData) {
  return runServerAction('staff.proposeCover', async (requestId) => {
    await proposeStaffCover(parseInput(formData), requestId);
    refreshStaff();
    return 'Replacement proposed. The configured publisher still decides.';
  });
}

export async function confirmStaffCoverAction(formData: FormData) {
  return runServerAction('staff.confirmCover', async (requestId) => {
    await confirmStaffCover(parseInput(formData), requestId);
    refreshStaff();
    return 'Replacement confirmed.';
  });
}

export async function recordStaffReliefAction(formData: FormData) {
  return runServerAction('staff.recordRelief', async (requestId) => {
    await recordStaffRelief(parseInput(formData), requestId);
    refreshStaff();
    return 'Unplanned relief shift recorded.';
  });
}

export async function saveStaffCoverageRuleAction(formData: FormData) {
  return runServerAction('staff.saveCoverageRule', async (requestId) => {
    await saveStaffCoverageRule(parseInput(formData), requestId);
    refreshStaff();
    return 'Minimum coverage rule saved.';
  });
}

export async function markStaffShiftActualAction(formData: FormData) {
  return runServerAction('staff.markShift', async (requestId) => {
    await markStaffShiftActual(parseInput(formData), requestId);
    refreshStaff();
    return 'Shift actual saved.';
  });
}

export async function raiseStaffDisputeAction(formData: FormData) {
  return runServerAction('staff.raiseDispute', async (requestId) => {
    await raiseStaffDispute(parseInput(formData), requestId);
    refreshStaff();
    return 'Attendance discrepancy raised for review.';
  });
}

export async function correctStaffShiftAction(formData: FormData) {
  return runServerAction('staff.correctShift', async (requestId) => {
    await correctStaffShift(parseInput(formData), requestId);
    refreshStaff();
    return 'Shift actual corrected with its original fact retained.';
  });
}

export async function decideStaffDisputeAction(formData: FormData) {
  return runServerAction('staff.decideDispute', async (requestId) => {
    await decideStaffDispute(parseInput(formData), requestId);
    refreshStaff();
    return 'Attendance discrepancy resolved.';
  });
}

export async function recordNoWorkExpectedAction(formData: FormData) {
  return runServerAction('staff.recordNoWorkExpected', async (requestId) => {
    const count = await recordNoWorkExpected(parseInput(formData), requestId);
    refreshStaff();
    return { data: count, message: 'No Work Expected dates saved.' };
  });
}

export async function saveStaffVerificationReviewAction(formData: FormData) {
  return runServerAction('staff.reviewVerification', async (requestId) => {
    const id = await saveVerificationReview(parseInput(formData), requestId);
    refreshStaff();
    return { data: id, message: 'Staff verification review saved.' };
  });
}

export async function resolveStaffGateErrorAction(formData: FormData) {
  return runServerAction('staff.resolveGateError', async (requestId) => {
    await resolveStaffGateError(parseInput(formData), requestId);
    refreshStaff();
    return 'Gate entry error resolved. The original gate record is unchanged.';
  });
}

export async function signStaffMonthAction(formData: FormData) {
  return runServerAction('staff.signMonth', async (requestId) => {
    const versionId = await signStaffMonth(parseInput(formData), requestId);
    refreshStaff();
    return { data: versionId, message: 'Monthly staff statement signed.' };
  });
}

export async function reopenStaffMonthAction(formData: FormData) {
  return runServerAction('staff.reopenMonth', async (requestId) => {
    await reopenStaffMonth(parseInput(formData), requestId);
    refreshStaff();
    return 'Monthly staff statement reopened.';
  });
}
