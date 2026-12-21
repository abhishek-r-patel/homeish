// Authorise campaign planning, voluntary support, venue, Accounts and settlement operations.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { AppError, createRequestId } from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { enforceRateLimit } from '../../../core/rate-limit';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';
import {
  campaignCancelInputSchema,
  campaignContributionInputSchema,
  campaignRecognitionWithdrawInputSchema,
  campaignContributionReviewInputSchema,
  campaignDispositionInputSchema,
  campaignInputSchema,
  campaignListSchema,
  campaignPledgeInputSchema,
  campaignPublicationInputSchema,
  campaignPublishInputSchema,
  campaignRefundInputSchema,
  campaignSpendInputSchema,
  campaignSummarySchema,
  campaignSupplierInputSchema,
  campaignVenueInputSchema,
  campaignVenueReleaseInputSchema,
  campaignVolunteerAssignInputSchema,
  campaignVolunteerInputSchema,
} from '../schemas/campaigns';

async function getContext(
  permission: string,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'event', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit(
      'otherWritesUserMinute',
      context.userId,
      context.requestId,
    );
  }
  return { context, societyId: context.societyId };
}

export async function getEventCampaigns() {
  const access = await getContext('event:campaign:summary');
  return callModuleRpc(
    access.context,
    'event_campaigns_get',
    { p_society_id: access.societyId },
    campaignListSchema,
    'Could not load campaigns. Refresh and retry.',
  );
}

export async function getEventCampaignSummary(input: unknown) {
  const campaignId = parseModuleInput(
    z.object({ campaignId: z.uuid() }),
    input,
  ).campaignId;
  const access = await getContext('event:campaign:summary');
  return callModuleRpc(
    access.context,
    'event_campaign_summary_get',
    { p_society_id: access.societyId, p_campaign_id: campaignId },
    campaignSummarySchema,
    'Could not load this campaign. Refresh and retry.',
  );
}

export async function saveEventCampaign(input: unknown, requestId: string) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const campaign = parseModuleInput(campaignInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_save',
    {
      p_society_id: access.societyId,
      p_campaign_id: campaign.campaignId,
      p_event_id: campaign.eventId,
      p_title: campaign.title,
      p_purpose: campaign.purpose,
      p_audience_scope: campaign.audienceScope,
      p_block_ids: campaign.blockIds,
      p_target_paise: campaign.targetPaise,
      p_budget_paise: campaign.budgetPaise,
      p_restricted_terms: campaign.restrictedTerms,
      p_venue_label: campaign.venueLabel,
      p_expected_version: campaign.expectedVersion,
      p_client_request_id: campaign.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The campaign was not saved. Check the audience, event and purpose.',
  );
}

export async function publishEventCampaign(input: unknown, requestId: string) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const campaign = parseModuleInput(campaignPublishInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_publish',
    {
      p_society_id: access.societyId,
      p_campaign_id: campaign.campaignId,
      p_expected_version: campaign.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.number().int().positive(),
    'The campaign was not published. Publish the linked event first and refresh the latest version.',
  );
}

export async function cancelEventCampaign(input: unknown, requestId: string) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const campaign = parseModuleInput(campaignCancelInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_cancel',
    {
      p_society_id: access.societyId,
      p_campaign_id: campaign.campaignId,
      p_expected_version: campaign.expectedVersion,
      p_reason: campaign.reason,
      p_request_id: access.context.requestId,
    },
    z.number().int().positive(),
    'The campaign was not cancelled. Release the venue and refresh the latest version.',
  );
}

export async function setEventCampaignVolunteer(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:own', true, requestId);
  const volunteer = parseModuleInput(campaignVolunteerInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_volunteer_opt',
    {
      p_society_id: access.societyId,
      p_campaign_id: volunteer.campaignId,
      p_opt_in: volunteer.optIn,
      p_client_request_id: volunteer.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The volunteer choice was not saved. The campaign may no longer be open.',
  );
}

export async function assignEventCampaignVolunteer(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const volunteer = parseModuleInput(campaignVolunteerAssignInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_volunteer_assign',
    {
      p_society_id: access.societyId,
      p_volunteer_id: volunteer.volunteerId,
      p_assigned_work: volunteer.assignedWork,
      p_expected_version: volunteer.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.number().int().positive(),
    'The volunteer assignment was not saved. Refresh the resident choice.',
  );
}

export async function saveEventCampaignPledge(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:own', true, requestId);
  const pledge = parseModuleInput(campaignPledgeInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_pledge_save',
    {
      p_society_id: access.societyId,
      p_campaign_id: pledge.campaignId,
      p_amount_paise: pledge.amountPaise,
      p_recognition_enabled: pledge.recognitionEnabled,
      p_active: pledge.active,
      p_expected_version: pledge.expectedVersion,
      p_client_request_id: pledge.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The pledge was not saved. Edit it before matching or withdraw it explicitly.',
  );
}

export async function submitEventCampaignContribution(
  input: unknown,
  requestId: string,
) {
  const contribution = parseModuleInput(campaignContributionInputSchema, input);
  const access = await getContext(
    contribution.supportKind === 'sponsorship'
      ? 'event:campaign:manage'
      : 'event:campaign:own',
    true,
    requestId,
  );
  return callModuleRpc(
    access.context,
    'event_campaign_contribution_submit',
    {
      p_society_id: access.societyId,
      p_campaign_id: contribution.campaignId,
      p_support_kind: contribution.supportKind,
      p_counterparty: contribution.counterparty,
      p_amount_paise: contribution.amountPaise,
      p_external_reference: contribution.externalReference,
      p_evidence_reference: contribution.evidenceReference,
      p_description: contribution.description,
      p_recognition_enabled: contribution.recognitionEnabled,
      p_client_request_id: contribution.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The payment reference was not submitted. Keep the reference and amount within the campaign rules.',
  );
}

export async function reviewEventCampaignContribution(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const review = parseModuleInput(campaignContributionReviewInputSchema, input);
  const id = await callModuleRpc(
    access.context,
    'event_campaign_contribution_review',
    {
      p_society_id: access.societyId,
      p_contribution_id: review.contributionId,
      p_decision: review.decision,
      p_reason: review.reason,
      p_allocation_paise: review.allocationPaise,
      p_expense_entry_id: review.expenseEntryId,
      p_account_id: review.accountId,
      p_received_on: review.receivedOn,
      p_expected_version: review.expectedVersion,
      p_client_request_id: review.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The contribution was not reviewed. Recheck the amount, Accounts receipt and latest version.',
  );
  await sendNotificationPushesForRequest(requestId);
  return id;
}

export async function withdrawEventCampaignRecognition(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:summary', true, requestId);
  const withdrawal = parseModuleInput(
    campaignRecognitionWithdrawInputSchema,
    input,
  );
  return callModuleRpc(
    access.context,
    'event_campaign_recognition_withdraw',
    {
      p_society_id: access.societyId,
      p_contribution_id: withdrawal.contributionId,
      p_expected_version: withdrawal.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'Recognition was not withdrawn. Refresh the supporter record and retry.',
  );
}

export async function saveEventCampaignSupplier(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const supplier = parseModuleInput(campaignSupplierInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_supplier_save',
    {
      p_society_id: access.societyId,
      p_campaign_id: supplier.campaignId,
      p_supplier_id: supplier.supplierId,
      p_supplier_name: supplier.supplierName,
      p_description: supplier.description,
      p_amount_paise: supplier.amountPaise,
      p_due_date: supplier.dueDate,
      p_status: supplier.status,
      p_expected_version: supplier.expectedVersion,
      p_client_request_id: supplier.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The supplier commitment was not saved. Check the campaign and amount.',
  );
}

export async function reserveEventCampaignVenue(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const venue = parseModuleInput(campaignVenueInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_venue_reserve',
    {
      p_society_id: access.societyId,
      p_campaign_id: venue.campaignId,
      p_amenity_id: venue.amenityId,
      p_starts_at: venue.startsAt,
      p_ends_at: venue.endsAt,
      p_attendance: venue.attendance,
      p_client_request_id: venue.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The venue was not reserved. Refresh capacity, attendance and dates.',
  );
}

export async function releaseEventCampaignVenue(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const venue = parseModuleInput(campaignVenueReleaseInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_venue_release',
    {
      p_society_id: access.societyId,
      p_campaign_id: venue.campaignId,
      p_expected_version: venue.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The venue was not released. Refresh the campaign and try again.',
  );
}

export async function linkEventCampaignSpend(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const spend = parseModuleInput(campaignSpendInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_spend_link',
    {
      p_society_id: access.societyId,
      p_campaign_id: spend.campaignId,
      p_commitment_id: spend.commitmentId,
      p_expense_entry_id: spend.expenseEntryId,
      p_amount_paise: spend.amountPaise,
      p_client_request_id: spend.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The spend was not linked. Check the Accounts amount and open commitment.',
  );
}

export async function recordEventCampaignRefund(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const refund = parseModuleInput(campaignRefundInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_refund_record',
    {
      p_society_id: access.societyId,
      p_campaign_id: refund.campaignId,
      p_contribution_id: refund.contributionId,
      p_amount_paise: refund.amountPaise,
      p_refunded_on: refund.refundedOn,
      p_external_reference: refund.externalReference,
      p_evidence_reference: refund.evidenceReference,
      p_reason: refund.reason,
      p_client_request_id: refund.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The refund was not recorded. Keep external proof and stay within the verified amount.',
  );
}

export async function saveEventCampaignDisposition(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const disposition = parseModuleInput(campaignDispositionInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_disposition_save',
    {
      p_society_id: access.societyId,
      p_campaign_id: disposition.campaignId,
      p_disposition_kind: disposition.dispositionKind,
      p_amount_paise: disposition.amountPaise,
      p_authority_reference: disposition.authorityReference,
      p_consent_reference: disposition.consentReference,
      p_reason: disposition.reason,
      p_client_request_id: disposition.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The restricted-balance decision was not saved. Recheck authority, consent and remaining balance.',
  );
}

export async function publishEventCampaignUtilisation(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('event:campaign:manage', true, requestId);
  const publication = parseModuleInput(campaignPublicationInputSchema, input);
  return callModuleRpc(
    access.context,
    'event_campaign_utilisation_publish',
    {
      p_society_id: access.societyId,
      p_campaign_id: publication.campaignId,
      p_publication_kind: publication.publicationKind,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    publication.publicationKind === 'final'
      ? 'Final totals were not published. Resolve proof, venue, commitments and the complete restricted balance.'
      : 'Interim totals were not published. Refresh the latest campaign state.',
  );
}
