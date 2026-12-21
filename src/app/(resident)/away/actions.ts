// Save private Away schedules, caretakers and exact visit responses.
'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import {
  cancelAwaySchedule,
  returnFromAway,
  saveAwaySchedule,
} from '@/core/away/operations';
import {
  hashAwayInvitationSecret,
  issueAwayInvitation,
  respondAwayVisit,
  confirmAwayVisitPrivacy,
  revokeAwayVisit,
  saveAwayVisit,
  respondAwayHelper,
} from '@/core/away/visits';

export async function saveAwayScheduleAction(formData: FormData) {
  return runServerAction('/away', async (requestId) => ({
    data: await saveAwaySchedule(readModuleActionInput(formData), requestId),
    message: 'Away schedule saved from the reviewed exact occurrences.',
  }));
}

export async function cancelAwayScheduleAction(formData: FormData) {
  return runServerAction('/away', async (requestId) => {
    await cancelAwaySchedule(readModuleActionInput(formData), requestId);
    revalidatePath('/away');
    return 'Future Away occurrences cancelled and linked visits revoked.';
  });
}

export async function returnFromAwayAction(formData: FormData) {
  return runServerAction('/away', async (requestId) => {
    await returnFromAway(readModuleActionInput(formData), requestId);
    revalidatePath('/away');
    return 'Away ended at the confirmed return time.';
  });
}

export async function saveAwayVisitAction(formData: FormData) {
  return runServerAction('/away', async (requestId) => ({
    data: await saveAwayVisit(readModuleActionInput(formData), requestId),
    message: 'Exact Away visit saved.',
  }));
}

export async function respondAwayVisitAction(formData: FormData) {
  return runServerAction('/away', async (requestId) => {
    await respondAwayVisit(readModuleActionInput(formData), requestId);
    return 'Private Away visit reply saved.';
  });
}

export async function confirmAwayVisitPrivacyAction(formData: FormData) {
  return runServerAction('away.visit.privacy_confirm', async (requestId) => {
    await confirmAwayVisitPrivacy(readModuleActionInput(formData), requestId);
    revalidatePath('/away');
    return 'Private neighbour confirmation saved.';
  });
}

export async function revokeAwayVisitAction(formData: FormData) {
  return runServerAction('/away', async (requestId) => {
    await revokeAwayVisit(readModuleActionInput(formData), requestId);
    return 'Away visit revoked immediately.';
  });
}

export async function issueAwayInvitationAction(formData: FormData) {
  return runServerAction('/away', async (requestId) => {
    const secret = randomUUID();
    const tokenHash = await hashAwayInvitationSecret(secret);
    const invitationId = await issueAwayInvitation(
      { visitId: formData.get('visitId'), tokenHash },
      requestId,
    );
    return {
      message: 'Private invitation created. Share this one-time secret once.',
      data: { invitationId, secret },
    };
  });
}

export async function respondAwayHelperAction(formData: FormData) {
  return runServerAction('/away', async (requestId) => {
    await respondAwayHelper(readModuleActionInput(formData), requestId);
    return 'Helper timing reply saved.';
  });
}
