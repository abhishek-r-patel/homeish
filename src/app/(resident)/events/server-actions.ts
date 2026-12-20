// Expose the resident's per-home event RSVP update.
'use server';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import { setEventRsvp } from '@/modules/event/server/operations';
import { rupeesFromPaise } from '@/lib/money';
import {
  saveEventCampaignPledge,
  setEventCampaignVolunteer,
  submitEventCampaignContribution,
  withdrawEventCampaignRecognition,
} from '@/modules/event/server/campaigns';

export async function setEventRsvpAction(form: FormData) {
  return runServerAction('/events/rsvp', async (requestId) => {
    const result = await setEventRsvp(readModuleActionInput(form), requestId);
    const charge =
      result.chargedPaise > 0
        ? ` ₹${rupeesFromPaise(result.chargedPaise)} is on your flat’s bill.`
        : '';
    return {
      message:
        result.status === 'going'
          ? `RSVP saved: ${result.headcount} going.${charge}`
          : 'RSVP saved: not going.',
      data: result,
    };
  });
}

export async function setEventCampaignVolunteerAction(form: FormData) {
  return runServerAction('/events', async (requestId) => ({
    data: await setEventCampaignVolunteer(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Volunteer choice saved. It does not grant another access role.',
  }));
}

export async function saveEventCampaignPledgeAction(form: FormData) {
  return runServerAction('/events', async (requestId) => {
    const input = readModuleActionInput(form);
    await saveEventCampaignPledge(input, requestId);
    return 'Pledge saved. It is not a debt or a financial entry.';
  });
}

export async function submitEventCampaignContributionAction(form: FormData) {
  return runServerAction<string>('/events', async (requestId) => ({
    data: await submitEventCampaignContribution(
      readModuleActionInput(form),
      requestId,
    ),
    message:
      'Reference sent for administrator review. It is not marked collected yet.',
  }));
}

export async function withdrawEventCampaignRecognitionAction(form: FormData) {
  return runServerAction('/events', async (requestId) => {
    await withdrawEventCampaignRecognition(
      readModuleActionInput(form),
      requestId,
    );
    return 'Supporter recognition withdrawn from future campaign totals.';
  });
}
