// Expose authorized event-management operations to administrator and committee screens.
'use server';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import {
  cancelEvent,
  createEvent,
  deleteEventDraft,
  publishEvent,
  updateEvent,
} from '@/modules/event/server/operations';
import { eventUpdateMessage } from '@/modules/event/server/summary';
import {
  assignEventCampaignVolunteer,
  cancelEventCampaign,
  linkEventCampaignSpend,
  publishEventCampaign,
  publishEventCampaignUtilisation,
  recordEventCampaignRefund,
  releaseEventCampaignVenue,
  reserveEventCampaignVenue,
  reviewEventCampaignContribution,
  saveEventCampaign,
  saveEventCampaignDisposition,
  saveEventCampaignSupplier,
  submitEventCampaignContribution,
  withdrawEventCampaignRecognition,
} from '@/modules/event/server/campaigns';

export async function createEventAction(form: FormData) {
  return runServerAction('/admin/events/new', async (requestId) => ({
    message: 'Event draft saved.',
    data: await createEvent(readModuleActionInput(form), requestId),
  }));
}

export async function updateEventAction(form: FormData) {
  return runServerAction('/admin/events/edit', async (requestId) => {
    const result = await updateEvent(readModuleActionInput(form), requestId);
    return {
      message: eventUpdateMessage(result),
      data: result,
    };
  });
}

export async function deleteEventDraftAction(form: FormData) {
  return runServerAction('/admin/events', async (requestId) => {
    await deleteEventDraft(readModuleActionInput(form), requestId);
    return 'Draft deleted.';
  });
}

export async function publishEventAction(form: FormData) {
  return runServerAction('/admin/events', async (requestId) => {
    const result = await publishEvent(readModuleActionInput(form), requestId);
    return result.notified === 0
      ? 'Event published. Nobody in the audience could be notified yet.'
      : `Event published and ${result.notified} ${result.notified === 1 ? 'person' : 'people'} notified.`;
  });
}

export async function cancelEventAction(form: FormData) {
  return runServerAction('/admin/events', async (requestId) => {
    const result = await cancelEvent(readModuleActionInput(form), requestId);
    return result.refundedUnits === 0
      ? 'Event cancelled and invited homes notified.'
      : `Event cancelled, invited homes notified and ${result.refundedUnits} ${result.refundedUnits === 1 ? 'flat' : 'flats'} credited.`;
  });
}

export async function saveEventCampaignAction(form: FormData) {
  return runServerAction<string>('/admin/events', async (requestId) => ({
    data: await saveEventCampaign(readModuleActionInput(form), requestId),
    message: 'Campaign draft saved.',
  }));
}

export async function publishEventCampaignAction(form: FormData) {
  return runServerAction('/admin/events', async (requestId) => {
    await publishEventCampaign(readModuleActionInput(form), requestId);
    return 'Campaign published to its recorded audience.';
  });
}

export async function cancelEventCampaignAction(form: FormData) {
  return runServerAction('/admin/events', async (requestId) => {
    await cancelEventCampaign(readModuleActionInput(form), requestId);
    return 'Campaign cancelled. Pending pledges and references were closed explicitly.';
  });
}

export async function assignEventCampaignVolunteerAction(form: FormData) {
  return runServerAction('/admin/events', async (requestId) => {
    await assignEventCampaignVolunteer(readModuleActionInput(form), requestId);
    return 'Volunteer work assigned.';
  });
}

export async function submitEventCampaignSponsorshipAction(form: FormData) {
  return runServerAction<string>('/admin/events', async (requestId) => ({
    data: await submitEventCampaignContribution(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Sponsorship sent for Accounts review.',
  }));
}

export async function reviewEventCampaignContributionAction(form: FormData) {
  return runServerAction('/admin/events', async (requestId) => {
    await reviewEventCampaignContribution(
      readModuleActionInput(form),
      requestId,
    );
    return 'Contribution review saved. No campaign amount was inferred from a balance.';
  });
}

export async function withdrawEventCampaignRecognitionAction(form: FormData) {
  return runServerAction('/admin/events', async (requestId) => {
    await withdrawEventCampaignRecognition(
      readModuleActionInput(form),
      requestId,
    );
    return 'Supporter recognition withdrawn from future campaign totals.';
  });
}

export async function saveEventCampaignSupplierAction(form: FormData) {
  return runServerAction<string>('/admin/events', async (requestId) => ({
    data: await saveEventCampaignSupplier(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Supplier commitment saved without posting spend.',
  }));
}

export async function reserveEventCampaignVenueAction(form: FormData) {
  return runServerAction<string>('/admin/events', async (requestId) => ({
    data: await reserveEventCampaignVenue(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Campaign venue reserved against the shared facility capacity.',
  }));
}

export async function releaseEventCampaignVenueAction(form: FormData) {
  return runServerAction('/admin/events', async (requestId) => ({
    data: await releaseEventCampaignVenue(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Campaign venue released.',
  }));
}

export async function linkEventCampaignSpendAction(form: FormData) {
  return runServerAction<string>('/admin/events', async (requestId) => ({
    data: await linkEventCampaignSpend(readModuleActionInput(form), requestId),
    message: 'Accounts spend linked to the campaign.',
  }));
}

export async function recordEventCampaignRefundAction(form: FormData) {
  return runServerAction<string>('/admin/events', async (requestId) => ({
    data: await recordEventCampaignRefund(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'External refund recorded with proof.',
  }));
}

export async function saveEventCampaignDispositionAction(form: FormData) {
  return runServerAction<string>('/admin/events', async (requestId) => ({
    data: await saveEventCampaignDisposition(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Restricted-balance decision saved.',
  }));
}

export async function publishEventCampaignUtilisationAction(form: FormData) {
  return runServerAction('/admin/events', async (requestId) => {
    await publishEventCampaignUtilisation(
      readModuleActionInput(form),
      requestId,
    );
    return 'Campaign statement published without rewriting earlier versions.';
  });
}
