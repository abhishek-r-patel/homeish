// Run re-authorized amenity definition, booking and cancellation server actions.
'use server';
import { runServerAction } from '@/core/actions/server-action';
import {
  recordAmenityActivity,
  decideAmenityEquipmentReplacement,
  overrideAmenityDeposit,
  recordAmenityDepositEvent,
  saveAmenity,
  saveAmenityCapacity,
  saveAmenitySeries,
  changeAmenitySeriesDate,
  createAmenityRequest,
  createAmenityRequestBundle,
  previewAmenityRequest,
  decideAmenityRequest,
  saveAmenityWatch,
  stopAmenityWatch,
  saveAmenityEquipment,
  offerAmenityEquipmentReplacement,
  reserveAmenityEquipment,
  reserveStandaloneAmenityEquipment,
  transitionStandaloneAmenityEquipment,
  assignStandaloneAmenityEquipment,
  recordStandaloneEquipmentDepositEvent,
  transitionAmenityEquipment,
  recordAmenityCheck,
  openAmenityDamage,
  respondAmenityDamage,
  settleAmenityDamage,
  resolveAmenityDamage,
  assignAmenityInspection,
  saveAmenityFacilitySettings,
  previewAmenityClosure,
  saveAmenityClosure,
  saveAmenityCalendarVisibility,
  saveAmenityDepositPolicy,
  bookAmenity,
  cancelAmenity,
  voidAmenityDepositEvent,
} from '@/modules/amenity/server/operations';
import {
  changeAmenityProgrammeSession,
  grantAmenityMakeup,
  issueAmenityVenueStatement,
  linkAmenityHireReceipt,
  openAmenityStatementDispute,
  previewAmenityVenueStatement,
  recordAmenityHireDeposit,
  recordAmenityProgrammeAttendance,
  redeemAmenityMakeup,
  resolveAmenityStatementDispute,
  saveAmenityHireAgreement,
  saveAmenityOrganiser,
  saveAmenityProgrammeBatch,
  saveAmenityProgrammeEnrolment,
  saveAmenityProgrammeSession,
  saveAmenitySalesDeclaration,
  setAmenityHireAgreementState,
  setAmenityProgrammeGuestLimit,
  setAmenityProgrammeAlert,
} from '@/modules/amenity/server/programmes';
import { ValidationError } from '@/core/errors';
function input(form: FormData): unknown {
  const raw = form.get('input');
  if (typeof raw !== 'string')
    throw new ValidationError({ form: 'Missing amenity details.' });
  try {
    return JSON.parse(raw);
  } catch {
    throw new ValidationError({ form: 'Invalid amenity details.' });
  }
}
export async function saveAmenityAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => {
    await saveAmenity(input(form), id);
    return 'Amenity and recurring slots saved.';
  });
}

export async function saveAmenityCapacityAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => {
    await saveAmenityCapacity(input(form), id);
    return 'Shared-facility capacity settings saved.';
  });
}

export async function saveAmenitySeriesAction(form: FormData) {
  return runServerAction('/amenities', async (id) => {
    await saveAmenitySeries(input(form), id);
    return 'All selected amenity dates were saved together.';
  });
}

export async function changeAmenitySeriesDateAction(form: FormData) {
  return runServerAction('/amenities', async (id) => {
    await changeAmenitySeriesDate(input(form), id);
    return 'The selected amenity date was changed.';
  });
}

export async function createAmenityRequestAction(form: FormData) {
  return runServerAction('/amenities', async (id) => ({
    data: await createAmenityRequest(input(form), id),
    message: 'Unreserved amenity request sent for admin review.',
  }));
}

export async function createAmenityRequestBundleAction(form: FormData) {
  return runServerAction('/amenities', async (id) => ({
    data: await createAmenityRequestBundle(input(form), id),
    message: 'Unreserved room bundle sent for admin review.',
  }));
}

export async function previewAmenityRequestAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await previewAmenityRequest(input(form), id),
    message: 'Current request impact previewed.',
  }));
}

export async function decideAmenityRequestAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await decideAmenityRequest(input(form), id),
    message: 'Amenity request decision saved.',
  }));
}

export async function saveAmenityWatchAction(form: FormData) {
  return runServerAction('/amenities', async (id) => ({
    data: await saveAmenityWatch(input(form), id),
    message:
      'Availability watch saved. Everyone remains eligible to book if capacity opens.',
  }));
}

export async function stopAmenityWatchAction(form: FormData) {
  return runServerAction('/amenities', async (id) => ({
    data: await stopAmenityWatch(input(form), id),
    message: 'Availability watch stopped.',
  }));
}

export async function saveAmenityEquipmentAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await saveAmenityEquipment(input(form), id),
    message: 'Facility equipment saved.',
  }));
}

export async function reserveAmenityEquipmentAction(form: FormData) {
  return runServerAction('/amenities', async (id) => ({
    data: await reserveAmenityEquipment(input(form), id),
    message: 'Equipment reserved for the linked booking.',
  }));
}

export async function reserveStandaloneAmenityEquipmentAction(form: FormData) {
  return runServerAction('/amenities', async (id) => ({
    data: await reserveStandaloneAmenityEquipment(input(form), id),
    message: 'Standalone equipment interval reserved.',
  }));
}

export async function transitionStandaloneAmenityEquipmentAction(
  form: FormData,
) {
  return runServerAction('/housekeeping', async (id) => ({
    data: await transitionStandaloneAmenityEquipment(input(form), id),
    message: 'Standalone equipment movement recorded.',
  }));
}

export async function assignStandaloneAmenityEquipmentAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await assignStandaloneAmenityEquipment(input(form), id),
    message: 'Standalone equipment supervisor assignment saved.',
  }));
}

export async function recordStandaloneEquipmentDepositEventAction(
  form: FormData,
) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await recordStandaloneEquipmentDepositEvent(input(form), id),
    message: 'External standalone equipment deposit event recorded.',
  }));
}

export async function transitionAmenityEquipmentAction(form: FormData) {
  return runServerAction('/housekeeping', async (id) => ({
    data: await transitionAmenityEquipment(input(form), id),
    message: 'Equipment movement recorded.',
  }));
}

export async function offerAmenityEquipmentReplacementAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await offerAmenityEquipmentReplacement(input(form), id),
    message: 'Equivalent equipment offered at the original fee and deposit.',
  }));
}

export async function decideAmenityEquipmentReplacementAction(form: FormData) {
  return runServerAction('/amenities', async (id) => {
    const result = await decideAmenityEquipmentReplacement(input(form), id);
    return {
      data: result,
      message:
        result.decision === 'accept'
          ? 'Equivalent equipment accepted. The original fee and deposit were kept.'
          : result.decision === 'replan'
            ? 'Replan recorded. The original booking is unchanged.'
            : 'Equipment booking cancelled. Existing refund rules were applied.',
    };
  });
}

export async function recordAmenityCheckAction(form: FormData) {
  return runServerAction('/housekeeping', async (id) => ({
    data: await recordAmenityCheck(input(form), id),
    message: 'Facility condition and attendance check recorded.',
  }));
}

export async function openAmenityDamageAction(form: FormData) {
  return runServerAction('/housekeeping', async (id) => ({
    data: await openAmenityDamage(input(form), id),
    message: 'Private damage review opened for the household.',
  }));
}

export async function respondAmenityDamageAction(form: FormData) {
  return runServerAction('/amenities', async (id) => ({
    data: await respondAmenityDamage(input(form), id),
    message: 'Damage response saved.',
  }));
}

export async function settleAmenityDamageAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => {
    const result = await settleAmenityDamage(input(form), id);
    return {
      data: result,
      message:
        result.status === 'manual_required'
          ? 'Settlement needs manual resolution because Billing or occupancy is unavailable.'
          : 'Damage settlement recorded.',
    };
  });
}

export async function resolveAmenityDamageAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await resolveAmenityDamage(input(form), id),
    message: 'Disputed damage amount and reason recorded.',
  }));
}

export async function assignAmenityInspectionAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await assignAmenityInspection(input(form), id),
    message: 'Facility inspection assignment saved.',
  }));
}

export async function saveAmenityFacilitySettingsAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => {
    await saveAmenityFacilitySettings(input(form), id);
    return 'Facility hire and damage settings saved.';
  });
}

export async function previewAmenityClosureAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await previewAmenityClosure(input(form), id),
    message: 'Affected closure dates previewed.',
  }));
}

export async function saveAmenityClosureAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await saveAmenityClosure(input(form), id),
    message: 'Facility closure saved.',
  }));
}
export async function bookAmenityAction(form: FormData) {
  return runServerAction('/amenities', async (id) => {
    await bookAmenity(input(form), id);
    return 'Booking saved. A required deposit keeps the slot reserved until it is fully recorded.';
  });
}
export async function cancelAmenityAction(form: FormData) {
  return runServerAction('/amenities', async (id) => {
    await cancelAmenity(input(form), id);
    return 'Booking cancelled. Any booking fee has been fully credited to the unit ledger.';
  });
}

export async function saveAmenityCalendarVisibilityAction(form: FormData) {
  return runServerAction('/admin/settings', async (id) => {
    await saveAmenityCalendarVisibility(input(form), id);
    return 'Amenity calendar visibility saved.';
  });
}

export async function recordAmenityActivityAction(form: FormData) {
  return runServerAction<string>('/admin/amenities', async (id) => ({
    data: await recordAmenityActivity(input(form), id),
    message: 'Facility activity recorded.',
  }));
}

export async function saveAmenityDepositPolicyAction(form: FormData) {
  return runServerAction('/admin/settings', async (id) => {
    await saveAmenityDepositPolicy(input(form), id);
    return 'Amenity deposit confirmation policy saved.';
  });
}

export async function overrideAmenityDepositAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await overrideAmenityDeposit(input(form), id),
    message: 'Booking deposit amount changed with its reason recorded.',
  }));
}

export async function recordAmenityDepositEventAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await recordAmenityDepositEvent(input(form), id),
    message:
      'Deposit event recorded. No external payment or refund was initiated.',
  }));
}

export async function voidAmenityDepositEventAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await voidAmenityDepositEvent(input(form), id),
    message: 'Deposit event voided and correction history preserved.',
  }));
}

export async function saveAmenityOrganiserAction(form: FormData) {
  return runServerAction<string>('/admin/amenities', async (id) => ({
    data: await saveAmenityOrganiser(input(form), id),
    message: 'Organiser saved.',
  }));
}

export async function setAmenityProgrammeGuestLimitAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await setAmenityProgrammeGuestLimit(input(form), id),
    message: 'Programme guest cap saved.',
  }));
}

export async function saveAmenityHireAgreementAction(form: FormData) {
  return runServerAction<string>('/admin/amenities', async (id) => ({
    data: await saveAmenityHireAgreement(input(form), id),
    message: 'Hire agreement saved.',
  }));
}

export async function setAmenityHireAgreementStateAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => {
    await setAmenityHireAgreementState(input(form), id);
    return 'Agreement state saved after affected-date checks.';
  });
}

export async function saveAmenityProgrammeBatchAction(form: FormData) {
  return runServerAction<string>('/admin/amenities', async (id) => ({
    data: await saveAmenityProgrammeBatch(input(form), id),
    message: 'Programme batch saved.',
  }));
}

export async function saveAmenityProgrammeSessionAction(form: FormData) {
  return runServerAction<string>('/admin/amenities', async (id) => ({
    data: await saveAmenityProgrammeSession(input(form), id),
    message:
      'Programme session reserved across the selected rooms and equipment.',
  }));
}

export async function changeAmenityProgrammeSessionAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => {
    await changeAmenityProgrammeSession(input(form), id);
    return 'Programme session updated without changing unaffected dates.';
  });
}

export async function saveAmenityProgrammeEnrolmentAction(form: FormData) {
  return runServerAction('/amenities', async (id) => ({
    data: await saveAmenityProgrammeEnrolment(input(form), id),
    message: 'Programme enrolment saved against the live seat limit.',
  }));
}

export async function recordAmenityProgrammeAttendanceAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await recordAmenityProgrammeAttendance(input(form), id),
    message: 'Attendance saved.',
  }));
}

export async function grantAmenityMakeupAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await grantAmenityMakeup(input(form), id),
    message: 'Make-up credit granted once.',
  }));
}

export async function redeemAmenityMakeupAction(form: FormData) {
  return runServerAction('/amenities', async (id) => ({
    data: await redeemAmenityMakeup(input(form), id),
    message: 'Make-up credit used for the available session.',
  }));
}

export async function setAmenityProgrammeAlertAction(form: FormData) {
  return runServerAction('/amenities', async (id) => ({
    data: await setAmenityProgrammeAlert(input(form), id),
    message: 'Seat alert saved without priority or hold.',
  }));
}

export async function saveAmenitySalesDeclarationAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await saveAmenitySalesDeclaration(input(form), id),
    message: 'Private aggregate sales declaration saved.',
  }));
}

export async function issueAmenityVenueStatementAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await issueAmenityVenueStatement(input(form), id),
    message: 'Versioned venue statement issued.',
  }));
}

export async function previewAmenityVenueStatementAction(form: FormData) {
  return runServerAction('/admin/amenities', async () => ({
    data: await previewAmenityVenueStatement(input(form)),
    message: 'Venue statement preview ready for review.',
  }));
}

export async function recordAmenityHireDepositAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await recordAmenityHireDeposit(input(form), id),
    message: 'External deposit movement recorded separately from rent.',
  }));
}

export async function linkAmenityHireReceiptAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await linkAmenityHireReceipt(input(form), id),
    message: 'Verified Accounts share linked to the venue statement.',
  }));
}

export async function openAmenityStatementDisputeAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => ({
    data: await openAmenityStatementDispute(input(form), id),
    message: 'Disputed amount paused on the statement.',
  }));
}

export async function resolveAmenityStatementDisputeAction(form: FormData) {
  return runServerAction('/admin/amenities', async (id) => {
    await resolveAmenityStatementDispute(input(form), id);
    return 'Statement dispute resolved with the recorded reason.';
  });
}
