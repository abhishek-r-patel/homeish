// Save private Away schedules, caretakers and exact visit responses.
'use server';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { ValidationError } from '@/core/errors';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import {
  cancelAwaySchedule,
  returnFromAway,
  reviewAwaySchedule,
  saveReviewedAwaySchedule,
  reviewAwayScheduleEdit,
  saveAwayScheduleEdit,
  reviewAwayFlatReturn,
  returnFromAllAway,
} from '@/core/away/operations';
import {
  hashAwayInvitationSecret,
  issueAwayInvitation,
  respondAwayVisit,
  confirmAwayVisitPrivacy,
  issueAwayNeighbourInvitation,
  claimAwayNeighbourInvitation,
  confirmAwayNeighbourInvitation,
  revokeAwayVisit,
  saveAwayVisit,
  saveAwayVisitBatch,
  respondAwayHelper,
} from '@/core/away/visits';

export async function saveAwayScheduleAction(formData: FormData) {
  return runServerAction('/away', async (requestId) => {
    const data = await saveReviewedAwaySchedule(
      readModuleActionInput(formData),
      requestId,
    );
    revalidatePath('/away');
    revalidatePath('/home');
    return {
      data,
      message: 'Away schedule saved from the reviewed exact occurrences.',
    };
  });
}

export async function reviewAwayScheduleAction(formData: FormData) {
  return runServerAction('away.schedule.review', async () => ({
    data: await reviewAwaySchedule(readModuleActionInput(formData)),
    message: 'Exact Away occurrences reviewed. Confirm the final save below.',
  }));
}

export async function reviewAwayScheduleEditAction(formData: FormData) {
  return runServerAction('away.schedule.edit.review', async () => ({
    data: await reviewAwayScheduleEdit(readModuleActionInput(formData)),
    message: 'Exact future Away occurrences reviewed.',
  }));
}

export async function saveAwayScheduleEditAction(formData: FormData) {
  return runServerAction('away.schedule.edit', async (requestId) => {
    await saveAwayScheduleEdit(readModuleActionInput(formData), requestId);
    revalidatePath('/away');
    revalidatePath('/home');
    return 'Future Away occurrences updated from the reviewed set.';
  });
}

export async function reviewAwayFlatReturnAction(formData: FormData) {
  return runServerAction('away.flat.return.review', async () => ({
    data: await reviewAwayFlatReturn(String(formData.get('unitId') ?? '')),
    message: 'Flat-wide return reviewed.',
  }));
}

export async function returnFromAllAwayAction(formData: FormData) {
  return runServerAction('away.flat.return', async (requestId) => {
    await returnFromAllAway(readModuleActionInput(formData), requestId);
    revalidatePath('/away');
    revalidatePath('/home');
    return 'All active Away coverage ended.';
  });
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

export async function saveAwayVisitBatchAction(formData: FormData) {
  return runServerAction('away.visit.batch', async (requestId) => ({
    data: await saveAwayVisitBatch(readModuleActionInput(formData), requestId),
    message: 'Exact Away visit dates saved together.',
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

export async function issueAwayNeighbourInvitationAction(formData: FormData) {
  return runServerAction('away.neighbour.invite', async (requestId) => {
    const secret = randomUUID();
    const tokenHash = await hashAwayInvitationSecret(secret);
    const details = readModuleActionInput(formData);
    if (typeof details !== 'object' || details === null) {
      throw new ValidationError({
        invitation: 'Check the private neighbour invitation.',
      });
    }
    const invitationId = await issueAwayNeighbourInvitation(
      {
        ...details,
        tokenHash,
      },
      requestId,
    );
    return {
      message: 'Private neighbour invitation created.',
      data: { invitationId, secret },
    };
  });
}

export async function claimAwayNeighbourInvitationAction(formData: FormData) {
  return runServerAction('away.neighbour.claim', async (requestId) => {
    const tokenHash = await hashAwayInvitationSecret(
      String(formData.get('secret') ?? ''),
    );
    const invitationId = await claimAwayNeighbourInvitation(
      { tokenHash },
      requestId,
    );
    revalidatePath('/away');
    return {
      data: { invitationId },
      message:
        'Private neighbour invitation claimed. The requesting household must confirm your identity and flat before visit hours appear.',
    };
  });
}

export async function confirmAwayNeighbourInvitationAction(formData: FormData) {
  return runServerAction('away.neighbour.confirm', async (requestId) => {
    const visitId = await confirmAwayNeighbourInvitation(
      readModuleActionInput(formData),
      requestId,
    );
    revalidatePath('/away');
    return {
      data: { visitId },
      message:
        'The neighbour identity was confirmed privately. The selected hours can now be accepted or declined.',
    };
  });
}

export async function respondAwayHelperAction(formData: FormData) {
  return runServerAction('/away', async (requestId) => {
    await respondAwayHelper(readModuleActionInput(formData), requestId);
    return 'Helper timing reply saved.';
  });
}
