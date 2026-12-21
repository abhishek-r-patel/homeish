// Enforce amenity access and invoke atomic reservations, immutable charges and full credits.
import 'server-only';
import { z } from 'zod';
import { AppError, createRequestId } from '../../../core/errors';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import { todayInTimeZone } from '@/modules/billing/server/format';
import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';
import { getModuleSettingAccess } from '../../../core/modules/setting-access';
import {
  amenityActivityInputSchema,
  amenityCapacityInputSchema,
  amenityCapacitySettingsSchema,
  amenitySeriesDateChangeInputSchema,
  amenitySeriesInputSchema,
  amenitySeriesSchema,
  amenityRequestInputSchema,
  amenityRequestBundleInputSchema,
  amenityRequestPreviewInputSchema,
  amenityRequestDecisionInputSchema,
  amenityWatchInputSchema,
  amenityWatchStopInputSchema,
  amenityRequestsSchema,
  amenityWatchesSchema,
  amenityEquipmentSaveInputSchema,
  amenityEquipmentReserveInputSchema,
  amenityStandaloneEquipmentReserveInputSchema,
  amenityStandaloneEquipmentTransitionInputSchema,
  amenityStandaloneEquipmentAssignmentInputSchema,
  amenityStandaloneEquipmentDepositEventInputSchema,
  amenityEquipmentTransitionInputSchema,
  amenityEquipmentReplacementDecisionInputSchema,
  amenityEquipmentReplacementOfferInputSchema,
  amenityEquipmentReplacementWorkSchema,
  amenityCheckInputSchema,
  amenityEquipmentSchema,
  amenityReservationsSchema,
  amenityEquipmentHiresSchema,
  amenityDamageOpenInputSchema,
  amenityDamageResponseInputSchema,
  amenityDamageSettleInputSchema,
  amenityDamageResolveInputSchema,
  amenityInspectionAssignmentInputSchema,
  amenityInspectionSupervisorsSchema,
  amenityFacilitySummarySchema,
  amenityDamageCasesSchema,
  amenityFacilitySettingsInputSchema,
  amenityClosurePreviewInputSchema,
  amenityClosureSaveInputSchema,
  amenityCalendarSchema,
  amenityCalendarSettingsSchema,
  amenityCalendarVisibilityInputSchema,
  amenityDepositEventInputSchema,
  amenityDepositOverrideInputSchema,
  amenityDepositPolicyInputSchema,
  amenityDepositVoidInputSchema,
  amenityFacilitiesReportSchema,
  amenityInputSchema,
  amenityBookingInputSchema,
  amenityCancelInputSchema,
  amenityMonthSchema,
  amenityWorkspaceSchema,
} from '../schemas/validation';
async function contextFor(
  permission = 'amenity:list',
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'amenity', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}
export async function getAmenityWorkspace(date?: string) {
  const { context, societyId } = await contextFor();
  let selected = date;
  if (selected === undefined) {
    const { data, error } = await context.db
      .from('societies')
      .select('timezone')
      .eq('id', societyId)
      .single();
    if (error || !data)
      throw new Error('Could not load the booking timezone.', { cause: error });
    const today = z.iso.date().parse(todayInTimeZone(data.timezone));
    const tomorrow = new Date(`${today}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    selected = tomorrow.toISOString().slice(0, 10);
  }
  return callModuleRpc(
    context,
    'amenity_workspace',
    {
      p_society_id: societyId,
      p_date: parseModuleInput(z.iso.date(), selected),
    },
    amenityWorkspaceSchema,
    'Could not load amenity availability.',
  );
}
export async function saveAmenity(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const v = parseModuleInput(amenityInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_save',
    {
      p_society_id: societyId,
      p_amenity_id: v.amenityId,
      p_name: v.name,
      p_capacity: v.capacity,
      p_fee_paise: v.feeRupees,
      p_rules: v.rules,
      p_active: v.active,
      p_slots: v.slots,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
      p_deposit_paise: v.depositRupees === 0 ? null : v.depositRupees,
      p_deposit_required_before_confirmation:
        v.depositRequired && v.depositRupees > 0,
    },
    z.uuid(),
    'Check recurring slots. Paid amenities require billing to be enabled.',
  );
}
export async function bookAmenity(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:book',
    true,
    requestId,
  );
  const v = parseModuleInput(amenityBookingInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_book',
    {
      p_society_id: societyId,
      p_amenity_id: v.amenityId,
      p_slot_id: v.slotId,
      p_date: v.date,
      p_unit_id: v.unitId,
      p_guest_count: v.guestCount,
      p_rules_accepted: v.rulesAccepted,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'This slot is unavailable. Check the 24-hour lead, guests, rules and billing status.',
  );
}
export async function cancelAmenity(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:cancel',
    true,
    requestId,
  );
  const v = parseModuleInput(amenityCancelInputSchema, input);
  const id = await callModuleRpc(
    context,
    'amenity_cancel',
    {
      p_society_id: societyId,
      p_booking_id: v.bookingId,
      p_reason: v.reason,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Resident cancellation ends when the slot starts. Administrators must provide a reason.',
  );
  await sendNotificationPushesForRequest(requestId);
  return id;
}

export async function getAmenityCalendarMonth(month?: string) {
  const { context, societyId } = await contextFor();
  let selected = month;
  if (selected === undefined) {
    const { data, error } = await context.db
      .from('societies')
      .select('timezone')
      .eq('id', societyId)
      .single();
    if (error || !data)
      throw new Error('Could not load the calendar timezone.', {
        cause: error,
      });
    selected = todayInTimeZone(data.timezone).slice(0, 7);
  }
  return callModuleRpc(
    context,
    'amenity_calendar_month',
    {
      p_society_id: societyId,
      p_month: `${parseModuleInput(amenityMonthSchema, selected)}-01`,
      p_limit: 500,
    },
    amenityCalendarSchema,
    'Could not load the amenity calendar. Refresh and retry.',
  );
}

export async function getAmenityCalendarSettings() {
  const { context, societyId } = await contextFor();
  const [settings, settingAccess] = await Promise.all([
    callModuleRpc(
      context,
      'amenity_calendar_settings_get',
      { p_society_id: societyId },
      amenityCalendarSettingsSchema,
      'Could not load amenity calendar settings.',
    ),
    getModuleSettingAccess('amenity', context),
  ]);
  return { ...settings, settingsAccess: Object.fromEntries(settingAccess) };
}

export async function saveAmenityCalendarVisibility(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityCalendarVisibilityInputSchema, input);
  await callModuleRpc(
    context,
    'amenity_calendar_visibility_save',
    {
      p_society_id: societyId,
      p_resident_calendar_identity: values.identity,
      p_request_id: context.requestId,
    },
    z.null(),
    'Could not save the amenity calendar setting. Refresh and retry.',
  );
}

export async function saveAmenityDepositPolicy(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityDepositPolicyInputSchema, input);
  await callModuleRpc(
    context,
    'amenity_deposit_policy_save',
    {
      p_society_id: societyId,
      p_policy: values.policy,
      p_request_id: context.requestId,
    },
    z.null(),
    'Could not save the amenity deposit policy. Refresh and retry.',
  );
}

export async function overrideAmenityDeposit(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityDepositOverrideInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_deposit_override',
    {
      p_society_id: societyId,
      p_booking_id: values.bookingId,
      p_amount_paise: values.amountRupees,
      p_reason: values.reason,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The deposit could not be changed. It may already be received or confirmed.',
  );
}

export async function recordAmenityDepositEvent(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityDepositEventInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_deposit_event_record',
    {
      p_society_id: societyId,
      p_booking_id: values.bookingId,
      p_kind: values.kind,
      p_amount_paise: values.amountRupees,
      p_event_date: values.eventDate,
      p_account_id: values.accountId,
      p_reference: values.reference,
      p_reason: values.reason,
      p_evidence_path: values.evidencePath,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The deposit event could not be recorded. Check the held balance, account, date and evidence.',
  );
}

export async function voidAmenityDepositEvent(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityDepositVoidInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_deposit_event_void',
    {
      p_society_id: societyId,
      p_event_id: values.eventId,
      p_reason: values.reason,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The deposit event could not be voided. Review the booking and recorded cash.',
  );
}

export async function getAmenityFacilitiesReport() {
  const { context, societyId } = await contextFor();
  return callModuleRpc(
    context,
    'amenity_facilities_report',
    { p_society_id: societyId, p_limit: 100, p_offset: 0 },
    amenityFacilitiesReportSchema,
    'Could not load the facilities report. Refresh and retry.',
  );
}

export async function getAmenityFacilitySummary() {
  const { context, societyId } = await contextFor();
  return callModuleRpc(
    context,
    'amenity_facility_summary_get',
    { p_society_id: societyId },
    amenityFacilitySummarySchema,
    'Could not load the current facility summary.',
  );
}

export async function getAmenityCapacitySettings() {
  const { context, societyId } = await contextFor();
  return callModuleRpc(
    context,
    'amenity_capacity_settings_get',
    { p_society_id: societyId },
    amenityCapacitySettingsSchema,
    'Could not load shared-facility capacity. Refresh and retry.',
  );
}

export async function saveAmenityCapacity(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityCapacityInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_capacity_save',
    {
      p_society_id: societyId,
      p_amenity_id: values.amenityId,
      p_parent_amenity_id: values.parentAmenityId,
      p_booking_mode: values.bookingMode,
      p_setup_minutes: values.setupMinutes,
      p_cleanup_minutes: values.cleanupMinutes,
      p_lead_minutes: values.leadMinutes,
      p_horizon_days: values.horizonDays,
      p_daily_limit: values.dailyLimit,
      p_rolling_limit: values.rollingLimit,
      p_weekly_peak_limit: values.weeklyPeakLimit,
      p_guest_capacity: values.guestCapacity,
      p_accessibility_features: values.accessibilityFeatures,
      p_expected_updated_at: values.expectedUpdatedAt,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Check the whole-space link, capacity mode, buffers and limits.',
  );
}

export async function saveAmenityFacilitySettings(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityFacilitySettingsInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_facility_settings_save',
    {
      p_society_id: societyId,
      p_equipment_hire_enabled: values.equipmentHireEnabled,
      p_damage_mode: values.damageMode,
      p_request_id: context.requestId,
    },
    z.null(),
    'Check the equipment hire and damage settlement settings.',
  );
}

export async function previewAmenityClosure(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    false,
    requestId,
  );
  const values = parseModuleInput(amenityClosurePreviewInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_closure_preview',
    {
      p_society_id: societyId,
      p_amenity_id: values.amenityId,
      p_starts_local: values.startsLocal,
      p_ends_local: values.endsLocal,
    },
    z
      .object({
        amenity_id: z.uuid(),
        starts_local: z.string(),
        ends_local: z.string(),
        affected: z.array(
          z.object({
            reservation_id: z.uuid(),
            booking_id: z.uuid(),
            unit_id: z.uuid(),
            starts_at: z.iso.datetime({ offset: true }),
            ends_at: z.iso.datetime({ offset: true }),
            version: z.number().int().positive(),
          }),
        ),
      })
      .strict(),
    'Could not preview the closure. Check the local dates.',
  );
}

export async function saveAmenityClosure(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityClosureSaveInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_closure_save',
    {
      p_society_id: societyId,
      p_amenity_id: values.amenityId,
      p_starts_local: values.startsLocal,
      p_ends_local: values.endsLocal,
      p_closure_kind: values.closureKind,
      p_reason: values.reason,
      p_confirmed_no_conflicts: values.confirmedNoConflicts,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Resolve affected bookings before this planned closure.',
  );
}

export async function getAmenitySeries() {
  const { context, societyId } = await contextFor();
  return callModuleRpc(
    context,
    'amenity_series_get',
    { p_society_id: societyId },
    amenitySeriesSchema,
    'Could not load repeated amenity dates.',
  );
}

export async function saveAmenitySeries(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:book',
    true,
    requestId,
  );
  const values = parseModuleInput(amenitySeriesInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_series_save',
    {
      p_society_id: societyId,
      p_amenity_id: values.amenityId,
      p_slot_id: values.slotId,
      p_unit_id: values.unitId,
      p_pattern: values.pattern,
      p_guest_count: values.guestCount,
      p_rules_accepted: values.rulesAccepted,
      p_dates: values.dates,
      p_expected_updated_at: values.expectedUpdatedAt,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Every selected date must pass capacity, lead, limits and rules together.',
  );
}

export async function changeAmenitySeriesDate(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:cancel',
    true,
    requestId,
  );
  const values = parseModuleInput(amenitySeriesDateChangeInputSchema, input);
  const id = await callModuleRpc(
    context,
    'amenity_series_date_change',
    {
      p_society_id: societyId,
      p_series_date_id: values.seriesDateId,
      p_action: values.action,
      p_new_date: values.newDate,
      p_reason: values.reason,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The new date is unavailable or this series changed. Refresh and retry.',
  );
  await sendNotificationPushesForRequest(requestId);
  return id;
}

export async function getAmenityRequests() {
  const { context, societyId } = await contextFor();
  return callModuleRpc(
    context,
    'amenity_requests_get',
    { p_society_id: societyId },
    amenityRequestsSchema,
    'Could not load amenity requests.',
  );
}

export async function createAmenityRequest(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:book',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityRequestInputSchema, input);
  const id = await callModuleRpc(
    context,
    'amenity_request_create',
    {
      p_society_id: societyId,
      p_amenity_id: values.amenityId,
      p_slot_id: values.slotId,
      p_date: values.date,
      p_unit_id: values.unitId,
      p_guest_count: values.guestCount,
      p_rules_accepted: values.rulesAccepted,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Check the current slot, guests, rules and occupancy.',
  );
  await sendNotificationPushesForRequest(requestId);
  return id;
}

export async function createAmenityRequestBundle(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:book',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityRequestBundleInputSchema, input);
  const id = await callModuleRpc(
    context,
    'amenity_request_bundle_create',
    {
      p_society_id: societyId,
      p_unit_id: values.unitId,
      p_rules_accepted: values.rulesAccepted,
      p_items: values.items.map((item) => ({
        amenity_id: item.amenityId,
        slot_id: item.slotId,
        date: item.date,
        guest_count: item.guestCount,
      })),
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Choose one to five current room and slot choices.',
  );
  await sendNotificationPushesForRequest(requestId);
  return id;
}

export async function previewAmenityRequest(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    false,
    requestId,
  );
  const values = parseModuleInput(amenityRequestPreviewInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_request_approval_preview',
    { p_society_id: societyId, p_request_id: values.requestId },
    z
      .object({
        request_id: z.uuid(),
        version: z.number().int().positive(),
        available: z.boolean(),
        items: z.array(
          z.object({
            item_id: z.uuid(),
            amenity_id: z.uuid(),
            date: z.iso.date(),
            guest_count: z.number().int().positive(),
            available: z.boolean(),
            conflict: z.unknown().nullable(),
            rules_changed: z.boolean(),
            competing_request_ids: z.array(z.uuid()),
          }),
        ),
      })
      .strict(),
    'The request changed. Refresh its approval preview.',
  );
}

export async function decideAmenityRequest(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityRequestDecisionInputSchema, input);
  const id = await callModuleRpc(
    context,
    'amenity_request_decide',
    {
      p_society_id: societyId,
      p_request_id: values.requestId,
      p_decision: values.decision,
      p_reason: values.reason,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_trace_id: context.requestId,
    },
    z.uuid(),
    'The request changed. Refresh before deciding.',
  );
  await sendNotificationPushesForRequest(requestId);
  return id;
}

export async function getAmenityWatches() {
  const { context, societyId } = await contextFor();
  return callModuleRpc(
    context,
    'amenity_watches_get',
    { p_society_id: societyId },
    amenityWatchesSchema,
    'Could not load availability watches.',
  );
}

export async function saveAmenityWatch(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:book',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityWatchInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_watch_save',
    {
      p_society_id: societyId,
      p_amenity_id: values.amenityId,
      p_slot_id: values.slotId,
      p_date: values.date,
      p_unit_id: values.unitId,
      p_any_time: values.anyTime,
      p_source_request_id: values.sourceRequestId,
      p_guest_count: values.guestCount,
      p_client_request_id: values.clientRequestId,
    },
    z.uuid(),
    'Choose a future exact slot or any time on that date.',
  );
}

export async function stopAmenityWatch(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:book',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityWatchStopInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_watch_stop',
    {
      p_society_id: societyId,
      p_watch_id: values.watchId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The availability watch changed. Refresh and retry.',
  );
}

export async function getAmenityEquipment(
  permission: 'amenity:list' | 'amenity:inspect' = 'amenity:list',
) {
  const { context, societyId } = await contextFor(permission);
  return callModuleRpc(
    context,
    'amenity_equipment_get',
    { p_society_id: societyId },
    amenityEquipmentSchema,
    'Could not load facility equipment.',
  );
}

export async function getAmenityEquipmentReplacementWork() {
  const { context, societyId } = await contextFor();
  return callModuleRpc(
    context,
    'amenity_equipment_replacements_get',
    { p_society_id: societyId },
    amenityEquipmentReplacementWorkSchema,
    'Could not load equipment replacement work.',
  );
}

export async function getAmenityReservations(
  date: string,
  permission: 'amenity:list' | 'amenity:inspect' = 'amenity:list',
) {
  const { context, societyId } = await contextFor(permission);
  return callModuleRpc(
    context,
    'amenity_reservations_get',
    {
      p_society_id: societyId,
      p_date: parseModuleInput(z.iso.date(), date),
    },
    amenityReservationsSchema,
    'Could not load facility reservations and equipment.',
  );
}

export async function saveAmenityEquipment(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityEquipmentSaveInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_equipment_save',
    {
      p_society_id: societyId,
      p_equipment_id: values.equipmentId,
      p_amenity_id: values.amenityId,
      p_name: values.name,
      p_quantity: values.quantity,
      p_fee_paise: values.feeRupees,
      p_deposit_paise: values.depositRupees,
      p_active: values.active,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Check equipment stock, optional prices and linked facility.',
  );
}

export async function reserveAmenityEquipment(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:book',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityEquipmentReserveInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_equipment_reserve',
    {
      p_society_id: societyId,
      p_equipment_id: values.equipmentId,
      p_reservation_id: values.reservationId,
      p_quantity: values.quantity,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Equipment stock is unavailable for this reservation interval.',
  );
}

export async function reserveStandaloneAmenityEquipment(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:book',
    true,
    requestId,
  );
  const values = parseModuleInput(
    amenityStandaloneEquipmentReserveInputSchema,
    input,
  );
  return callModuleRpc(
    context,
    'amenity_equipment_standalone_reserve',
    {
      p_society_id: societyId,
      p_equipment_id: values.equipmentId,
      p_unit_id: values.unitId,
      p_starts_local: values.startsLocal,
      p_ends_local: values.endsLocal,
      p_quantity: values.quantity,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Choose a future standalone interval with available stock.',
  );
}

export async function getStandaloneAmenityEquipmentHires(
  permission: 'amenity:list' | 'amenity:inspect' = 'amenity:list',
) {
  const { context, societyId } = await contextFor(permission);
  return callModuleRpc(
    context,
    'amenity_equipment_hires_get',
    { p_society_id: societyId },
    amenityEquipmentHiresSchema,
    'Could not load standalone equipment hires.',
  );
}

export async function transitionStandaloneAmenityEquipment(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:inspect',
    true,
    requestId,
  );
  const values = parseModuleInput(
    amenityStandaloneEquipmentTransitionInputSchema,
    input,
  );
  return callModuleRpc(
    context,
    'amenity_equipment_hire_transition',
    {
      p_society_id: societyId,
      p_hire_id: values.hireId,
      p_action: values.action,
      p_evidence_path: values.evidencePath,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The standalone equipment hire changed. Refresh and retry.',
  );
}

export async function assignStandaloneAmenityEquipment(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(
    amenityStandaloneEquipmentAssignmentInputSchema,
    input,
  );
  return callModuleRpc(
    context,
    'amenity_equipment_hire_assignment_save',
    {
      p_society_id: societyId,
      p_hire_id: values.hireId,
      p_membership_id: values.membershipId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Assign an active housekeeping supervisor or use admin-only inspection.',
  );
}

export async function recordStandaloneEquipmentDepositEvent(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(
    amenityStandaloneEquipmentDepositEventInputSchema,
    input,
  );
  return callModuleRpc(
    context,
    'amenity_equipment_hire_deposit_event_record',
    {
      p_society_id: societyId,
      p_hire_id: values.hireId,
      p_kind: values.kind,
      p_amount_paise: values.amountRupees,
      p_event_date: values.eventDate,
      p_evidence_path: values.evidencePath,
      p_reason: values.reason,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Record an external deposit event without exceeding the held amount.',
  );
}

export async function transitionAmenityEquipment(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:inspect',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityEquipmentTransitionInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_equipment_transition',
    {
      p_society_id: societyId,
      p_equipment_reservation_id: values.equipmentReservationId,
      p_action: values.action,
      p_quantity: values.quantity,
      p_note: values.note,
      p_evidence_path: values.evidencePath,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Check the equipment state and issued or returned quantity.',
  );
}

export async function offerAmenityEquipmentReplacement(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(
    amenityEquipmentReplacementOfferInputSchema,
    input,
  );
  const result = await callModuleRpc(
    context,
    'amenity_equipment_replacement_offer',
    {
      p_society_id: societyId,
      p_work_id: values.workId,
      p_replacement_equipment_id: values.replacementEquipmentId,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({
      id: z.uuid(),
      status: z.literal('offered'),
      version: z.number().int().positive(),
    }),
    'Choose different active equipment for the current affected booking.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function decideAmenityEquipmentReplacement(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:book',
    true,
    requestId,
  );
  const values = parseModuleInput(
    amenityEquipmentReplacementDecisionInputSchema,
    input,
  );
  const result = await callModuleRpc(
    context,
    'amenity_equipment_replacement_decide',
    {
      p_society_id: societyId,
      p_work_id: values.workId,
      p_decision: values.decision,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({
      id: z.uuid(),
      decision: z.enum(['accept', 'replan', 'cancel']),
      status: z.enum(['accepted', 'replan_requested', 'cancelled']),
      version: z.number().int().positive(),
    }),
    'The replacement offer changed, or the new stock was taken. The original booking was kept.',
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function recordAmenityCheck(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:inspect',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityCheckInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_check_record',
    {
      p_society_id: societyId,
      p_reservation_id: values.reservationId,
      p_phase: values.phase,
      p_attendee_count: values.attendeeCount,
      p_note: values.note,
      p_evidence_path: values.evidencePath,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Check the reservation, phase, count and optional evidence.',
  );
}

export async function getAmenityDamageCases(
  permission: 'amenity:list' | 'amenity:inspect' = 'amenity:list',
) {
  const { context, societyId } = await contextFor(permission);
  return callModuleRpc(
    context,
    'amenity_damage_cases_get',
    { p_society_id: societyId },
    amenityDamageCasesSchema,
    'Could not load private facility damage reviews.',
  );
}

export async function openAmenityDamage(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:inspect',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityDamageOpenInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_damage_open',
    {
      p_society_id: societyId,
      p_reservation_id: values.reservationId,
      p_amount_paise: values.amountRupees,
      p_evidence_path: values.evidencePath,
      p_reason: values.reason,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Attach private evidence to the current booking and valid amount.',
  );
}

export async function respondAmenityDamage(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:book',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityDamageResponseInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_damage_respond',
    {
      p_society_id: societyId,
      p_case_id: values.caseId,
      p_response: values.response,
      p_note: values.note,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The damage report is no longer available for your household reply.',
  );
}

export async function settleAmenityDamage(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityDamageSettleInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_damage_settle',
    {
      p_society_id: societyId,
      p_case_id: values.caseId,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({ status: z.string() }).passthrough(),
    'Wait for a valid response or explicit admin action; Billing and occupancy must be rechecked.',
  );
}

export async function resolveAmenityDamage(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityDamageResolveInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_damage_resolve',
    {
      p_society_id: societyId,
      p_case_id: values.caseId,
      p_resolved_amount_paise: values.resolvedAmountRupees,
      p_note: values.note,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Resolve the dispute with a valid amount and reason.',
  );
}

export async function assignAmenityInspection(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(
    amenityInspectionAssignmentInputSchema,
    input,
  );
  return callModuleRpc(
    context,
    'amenity_inspection_assignment_save',
    {
      p_society_id: societyId,
      p_reservation_id: values.reservationId,
      p_membership_id: values.membershipId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Choose an active housekeeping supervisor for this reservation.',
  );
}

export async function getAmenityInspectionSupervisors() {
  const { context, societyId } = await contextFor('amenity:manage', false);
  return callModuleRpc(
    context,
    'amenity_inspection_supervisors_get',
    { p_society_id: societyId },
    amenityInspectionSupervisorsSchema,
    'Could not load active housekeeping supervisors.',
  );
}

export async function recordAmenityActivity(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor(
    'amenity:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(amenityActivityInputSchema, input);
  return callModuleRpc(
    context,
    'amenity_activity_record',
    {
      p_society_id: societyId,
      p_source_kind: values.sourceType,
      p_source_id: values.sourceId,
      p_activity_kind: values.activityKind,
      p_occurred_at_local: values.occurredAtLocal,
      p_note: values.note,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The facility activity was not saved. Choose an enabled, existing source and retry.',
  );
}
