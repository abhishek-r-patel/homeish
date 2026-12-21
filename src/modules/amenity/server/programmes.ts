// Authorise programme scheduling, participation, statements and separate organiser money.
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
import {
  attendanceInputSchema,
  hireAgreementInputSchema,
  hireAgreementStateInputSchema,
  hireDepositInputSchema,
  hireReceiptInputSchema,
  makeupGrantInputSchema,
  makeupRedeemInputSchema,
  organiserInputSchema,
  programmeAlertInputSchema,
  programmeBatchInputSchema,
  programmeGuestLimitInputSchema,
  programmeEnrolmentInputSchema,
  programmeSessionInputSchema,
  programmeSessionTransitionInputSchema,
  salesDeclarationInputSchema,
  statementDisputeInputSchema,
  statementDisputeResolveInputSchema,
  statementIssueInputSchema,
  statementPreviewInputSchema,
  venueProgrammesSchema,
  venueStatementPreviewSchema,
  venueStatementDocumentSchema,
} from '../schemas/programmes';

async function getContext(
  permission: string,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'amenity', permission, write });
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

export async function getAmenityProgrammes() {
  const access = await getContext('amenity:programme:read');
  return callModuleRpc(
    access.context,
    'amenity_programmes_get',
    { p_society_id: access.societyId },
    venueProgrammesSchema,
    'Could not load venue programmes. Refresh and retry.',
  );
}

export async function saveAmenityOrganiser(input: unknown, requestId: string) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const organiser = parseModuleInput(organiserInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_organiser_save',
    {
      p_society_id: access.societyId,
      p_organiser_id: organiser.organiserId,
      p_name: organiser.name,
      p_kind: organiser.organiserKind,
      p_contact_reference: organiser.contactReference,
      p_active: organiser.active,
      p_expected_version: organiser.expectedVersion,
      p_client_request_id: organiser.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The organiser was not saved. Check the name and latest version.',
  );
}

export async function saveAmenityHireAgreement(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const agreement = parseModuleInput(hireAgreementInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_hire_agreement_save',
    {
      p_society_id: access.societyId,
      p_agreement_id: agreement.agreementId,
      p_organiser_id: agreement.organiserId,
      p_title: agreement.title,
      p_programme_kind: agreement.programmeKind,
      p_starts_on: agreement.startsOn,
      p_ends_on: agreement.endsOn,
      p_rate_basis: agreement.rateBasis,
      p_rate_paise: agreement.ratePaise,
      p_sales_rate_bps: agreement.salesRateBps,
      p_cancellation_fee_paise: agreement.cancellationFeePaise,
      p_monthly_mode: agreement.monthlyMode,
      p_due_days: agreement.dueDays,
      p_deposit_paise: agreement.depositPaise,
      p_terms: agreement.terms,
      p_activate: agreement.activate,
      p_expected_version: agreement.expectedVersion,
      p_client_request_id: agreement.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The hire agreement was not saved. Recheck the dated rate and organiser.',
  );
}

export async function setAmenityHireAgreementState(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const agreement = parseModuleInput(hireAgreementStateInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_hire_agreement_state',
    {
      p_society_id: access.societyId,
      p_agreement_id: agreement.agreementId,
      p_state: agreement.state,
      p_expected_version: agreement.expectedVersion,
      p_reason: agreement.reason,
      p_request_id: access.context.requestId,
    },
    z.number().int().positive(),
    'The agreement state was not changed. Resolve affected sessions first.',
  );
}

export async function saveAmenityProgrammeBatch(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const batch = parseModuleInput(programmeBatchInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_batch_save',
    {
      p_society_id: access.societyId,
      p_batch_id: batch.batchId,
      p_agreement_id: batch.agreementId,
      p_title: batch.title,
      p_booking_mode: batch.bookingMode,
      p_seat_capacity: batch.seatCapacity,
      p_trial_enabled: batch.trialEnabled,
      p_open: batch.open,
      p_expected_version: batch.expectedVersion,
      p_client_request_id: batch.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The programme batch was not saved. Check the agreement and seat capacity.',
  );
}

export async function setAmenityProgrammeGuestLimit(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const limit = parseModuleInput(programmeGuestLimitInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_programme_guest_limit_set',
    {
      p_society_id: access.societyId,
      p_amenity_id: limit.amenityId,
      p_limit: limit.limit,
      p_expected_updated_at: limit.expectedUpdatedAt,
      p_request_id: access.context.requestId,
    },
    z.iso.datetime({ offset: true }),
    'The programme guest cap was not saved. Refresh the amenity and retry.',
  );
}

export async function saveAmenityProgrammeSession(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const session = parseModuleInput(programmeSessionInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_programme_session_save',
    {
      p_society_id: access.societyId,
      p_batch_id: session.batchId,
      p_amenity_ids: session.amenityIds,
      p_starts_at: session.startsAt,
      p_ends_at: session.endsAt,
      p_seat_capacity: session.seatCapacity,
      p_organiser_guest_count: session.organiserGuestCount,
      p_equipment: session.equipment,
      p_client_request_id: session.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The session was not reserved. Refresh rooms, equipment and dates; the original set is unchanged.',
  );
}

export async function changeAmenityProgrammeSession(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const transition = parseModuleInput(
    programmeSessionTransitionInputSchema,
    input,
  );
  return callModuleRpc(
    access.context,
    'amenity_session_transition',
    {
      p_society_id: access.societyId,
      p_session_id: transition.sessionId,
      p_action: transition.action,
      p_new_starts_at: transition.newStartsAt,
      p_new_ends_at: transition.newEndsAt,
      p_delivered_minutes: transition.deliveredMinutes,
      p_cancelled_fee_paise: transition.cancelledFeePaise,
      p_expected_version: transition.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.number().int().positive(),
    'The session was not changed. On a move, refresh availability and retry the complete session.',
  );
}

export async function saveAmenityProgrammeEnrolment(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:enrol', true, requestId);
  const enrolment = parseModuleInput(programmeEnrolmentInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_enrolment_save',
    {
      p_society_id: access.societyId,
      p_batch_id: enrolment.batchId,
      p_session_id: enrolment.sessionId,
      p_unit_id: enrolment.unitId,
      p_resident_seats: enrolment.residentSeats,
      p_dependent_seats: enrolment.dependentSeats,
      p_organiser_guest_seats: enrolment.organiserGuestSeats,
      p_guardian_confirmed: enrolment.guardianConfirmed,
      p_trial: enrolment.trial,
      p_client_request_id: enrolment.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The enrolment was not saved. The final seat may have been taken, or the guardian confirmation is missing.',
  );
}

export async function recordAmenityProgrammeAttendance(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const attendance = parseModuleInput(attendanceInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_attendance_record',
    {
      p_society_id: access.societyId,
      p_session_id: attendance.sessionId,
      p_enrolment_id: attendance.enrolmentId,
      p_attendance_kind: attendance.attendanceKind,
      p_attended_seats: attendance.attendedSeats,
      p_note: attendance.note,
      p_client_request_id: attendance.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'Attendance was not recorded. It cannot exceed the enrolled seats.',
  );
}

export async function grantAmenityMakeup(input: unknown, requestId: string) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const makeup = parseModuleInput(makeupGrantInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_makeup_grant',
    {
      p_society_id: access.societyId,
      p_enrolment_id: makeup.enrolmentId,
      p_original_session_id: makeup.originalSessionId,
      p_seat_count: makeup.seatCount,
      p_reason: makeup.reason,
      p_expires_on: makeup.expiresOn,
      p_client_request_id: makeup.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The make-up credit was not granted. Use recorded attendance and a future expiry.',
  );
}

export async function redeemAmenityMakeup(input: unknown, requestId: string) {
  const access = await getContext('amenity:programme:enrol', true, requestId);
  const makeup = parseModuleInput(makeupRedeemInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_makeup_redeem',
    {
      p_society_id: access.societyId,
      p_makeup_id: makeup.makeupId,
      p_session_id: makeup.sessionId,
      p_expected_version: makeup.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The make-up was not used. Refresh the credit and check the replacement seat.',
  );
}

export async function setAmenityProgrammeAlert(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:enrol', true, requestId);
  const alert = parseModuleInput(programmeAlertInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_programme_alert_set',
    {
      p_society_id: access.societyId,
      p_session_id: alert.sessionId,
      p_requested_seats: alert.requestedSeats,
      p_stop: alert.stop,
      p_client_request_id: alert.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The availability alert was not saved. It provides no priority or hold.',
  );
}

export async function saveAmenitySalesDeclaration(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const declaration = parseModuleInput(salesDeclarationInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_sales_declaration_save',
    {
      p_society_id: access.societyId,
      p_agreement_id: declaration.agreementId,
      p_period_month: declaration.periodMonth,
      p_collected_sales_paise: declaration.collectedSalesPaise,
      p_eligible_refunds_paise: declaration.eligibleRefundsPaise,
      p_reference: declaration.reference,
      p_confirm: declaration.confirm,
      p_expected_version: declaration.expectedVersion,
      p_client_request_id: declaration.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The aggregate sales declaration was not saved. No student-level sales are accepted.',
  );
}

export async function previewAmenityVenueStatement(input: unknown) {
  const access = await getContext('amenity:programme:manage');
  const statement = parseModuleInput(statementPreviewInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_venue_statement_preview',
    {
      p_society_id: access.societyId,
      p_agreement_id: statement.agreementId,
      p_period_month: statement.periodMonth,
    },
    venueStatementPreviewSchema,
    'The statement preview was not available. Check delivered use and the sales declaration.',
  );
}

export async function issueAmenityVenueStatement(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const statement = parseModuleInput(statementIssueInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_venue_statement_issue',
    {
      p_society_id: access.societyId,
      p_agreement_id: statement.agreementId,
      p_period_month: statement.periodMonth,
      p_pdf_path: statement.pdfPath,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The venue statement was not issued. Fix the preview and try once more.',
  );
}

export async function recordAmenityHireDeposit(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const deposit = parseModuleInput(hireDepositInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_hire_deposit_record',
    {
      p_society_id: access.societyId,
      p_agreement_id: deposit.agreementId,
      p_event_kind: deposit.eventKind,
      p_amount_paise: deposit.amountPaise,
      p_external_reference: deposit.externalReference,
      p_evidence_reference: deposit.evidenceReference,
      p_occurred_on: deposit.occurredOn,
      p_reason: deposit.reason,
      p_client_request_id: deposit.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The external deposit movement was not recorded. It stays separate from rent.',
  );
}

export async function linkAmenityHireReceipt(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const receipt = parseModuleInput(hireReceiptInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_hire_receipt_link',
    {
      p_society_id: access.societyId,
      p_statement_id: receipt.statementId,
      p_expense_entry_id: receipt.expenseEntryId,
      p_amount_paise: receipt.amountPaise,
      p_client_request_id: receipt.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The Accounts receipt was not linked. Recheck the remaining statement and receipt amounts.',
  );
}

export async function openAmenityStatementDispute(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const dispute = parseModuleInput(statementDisputeInputSchema, input);
  return callModuleRpc(
    access.context,
    'amenity_statement_dispute_open',
    {
      p_society_id: access.societyId,
      p_statement_id: dispute.statementId,
      p_line_id: dispute.lineId,
      p_amount_paise: dispute.amountPaise,
      p_reason: dispute.reason,
      p_client_request_id: dispute.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The disputed amount was not recorded. It cannot exceed the statement.',
  );
}

export async function resolveAmenityStatementDispute(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('amenity:programme:manage', true, requestId);
  const dispute = parseModuleInput(statementDisputeResolveInputSchema, input);
  await callModuleRpc(
    access.context,
    'amenity_statement_dispute_resolve',
    {
      p_society_id: access.societyId,
      p_dispute_id: dispute.disputeId,
      p_decision: dispute.decision,
      p_resolution: dispute.resolution,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The dispute was not resolved. Give a reasoned decision and refresh the latest state.',
  );
}

export async function getAmenityVenueStatementDocument(input: unknown) {
  const statementId = parseModuleInput(
    z.object({ statementId: z.uuid() }),
    input,
  ).statementId;
  const access = await getContext('amenity:programme:manage');
  return callModuleRpc(
    access.context,
    'amenity_venue_statement_pdf_get',
    {
      p_society_id: access.societyId,
      p_statement_id: statementId,
    },
    venueStatementDocumentSchema,
    'Could not load this venue statement.',
  );
}
