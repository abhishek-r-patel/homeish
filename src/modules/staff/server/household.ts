// Run P71A household-period, visit history, gate error and verification operations.
import 'server-only';

import { z } from 'zod';
import { enforceRateLimit } from '../../../core/rate-limit';
import {
  staffGateDaysInputSchema,
  staffGateDaysPreviewSchema,
  staffGateErrorInputSchema,
  staffGateErrorResolveInputSchema,
  staffPeriodEndInputSchema,
  staffPeriodInputSchema,
  staffPeriodPauseInputSchema,
  staffPeriodResumeInputSchema,
  staffPeriodsSchema,
  staffServiceDayInputSchema,
  staffVisitsExportRowsSchema,
  staffVerificationReviewInputSchema,
  staffVisitMonthSchema,
} from '../schemas/cover';
import {
  getStaffCoverContext,
  parseCoverInput,
  staffCoverRpc,
} from './cover-access';
import { staffRpc } from './queries';

export async function getHouseholdStaffPeriods() {
  return (
    await staffCoverRpc(
      'staff:visits',
      'staff_period_list',
      {},
      staffPeriodsSchema,
      'Could not load household helper arrangements.',
    )
  ).result;
}

export async function saveHouseholdPeriod(input: unknown, requestId: string) {
  const values = parseCoverInput(staffPeriodInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:visits',
      'staff_period_save',
      {
        p_period_id: values.periodId,
        p_link_id: values.linkId,
        p_arrangement: values.arrangement,
        p_start_date: values.startDate,
        p_end_date: values.endDate,
        p_weekdays: values.weekdays,
        p_starts_at: values.startsAt,
        p_ends_at: values.endsAt,
        p_expected_version: values.expectedVersion,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not save the household helper arrangement.',
      { requestId, write: true },
    )
  ).result;
}

export async function pauseHouseholdPeriod(input: unknown, requestId: string) {
  const values = parseCoverInput(staffPeriodPauseInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:visits',
      'staff_period_pause',
      {
        p_period_id: values.periodId,
        p_starts_on: values.startsOn,
        p_ends_on: values.endsOn,
        p_reason: values.reason,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not pause the household helper arrangement.',
      { requestId, write: true },
    )
  ).result;
}

export async function resumeHouseholdPeriod(input: unknown, requestId: string) {
  const values = parseCoverInput(staffPeriodResumeInputSchema, input);
  await staffCoverRpc(
    'staff:visits',
    'staff_period_resume',
    { p_pause_id: values.pauseId, p_request_id: requestId },
    z.unknown(),
    'Could not resume the household helper arrangement.',
    { requestId, write: true },
  );
}

export async function endHouseholdPeriod(input: unknown, requestId: string) {
  const values = parseCoverInput(staffPeriodEndInputSchema, input);
  await staffCoverRpc(
    'staff:visits',
    'staff_period_end',
    {
      p_period_id: values.periodId,
      p_end_date: values.endDate,
      p_expected_version: values.expectedVersion,
      p_request_id: requestId,
    },
    z.unknown(),
    'Could not end the household helper arrangement.',
    { requestId, write: true },
  );
}

export async function saveVerificationReview(
  input: unknown,
  requestId: string,
) {
  const values = parseCoverInput(staffVerificationReviewInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:plan',
      'staff_verification_review_save',
      {
        p_staff_id: values.staffId,
        p_reviewed_on: values.reviewedOn,
        p_next_review_on: values.nextReviewOn,
        p_note: values.note,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not save the verification review.',
      { requestId, write: true },
    )
  ).result;
}

export async function readStaffVisitMonth(periodId: string, month: string) {
  return (
    await staffCoverRpc(
      'staff:visits',
      'staff_visit_month',
      { p_period_id: periodId, p_month: month },
      staffVisitMonthSchema,
      'Could not load the helper visit month.',
    )
  ).result;
}

export async function previewStaffGateDays(periodId: string, month: string) {
  return (
    await staffCoverRpc(
      'staff:visits',
      'staff_gate_days_preview',
      { p_period_id: periodId, p_month: month },
      staffGateDaysPreviewSchema,
      'Could not preview eligible gate days.',
    )
  ).result;
}

export async function markStaffGateDays(input: unknown, requestId: string) {
  const values = parseCoverInput(staffGateDaysInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:visits',
      'staff_gate_days_mark',
      {
        p_period_id: values.periodId,
        p_month: values.month,
        p_dates: values.dates,
        p_preview_version: values.previewVersion,
        p_request_id: requestId,
      },
      z.number().int().nonnegative(),
      'Could not mark the selected gate days.',
      { requestId, write: true },
    )
  ).result;
}

export async function setStaffServiceDay(input: unknown, requestId: string) {
  const values = parseCoverInput(staffServiceDayInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:visits',
      'staff_service_day_set',
      {
        p_period_id: values.periodId,
        p_service_date: values.serviceDate,
        p_status: values.status,
        p_expected_version: values.expectedVersion,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not save the flat service day.',
      { requestId, write: true },
    )
  ).result;
}

export async function flagStaffGateError(input: unknown, requestId: string) {
  const values = parseCoverInput(staffGateErrorInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:visits',
      'staff_gate_error_flag',
      {
        p_period_id: values.periodId,
        p_attendance_id: values.attendanceId,
        p_reason: values.reason,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not report the gate entry.',
      { requestId, write: true },
    )
  ).result;
}

export async function resolveStaffGateError(input: unknown, requestId: string) {
  const values = parseCoverInput(staffGateErrorResolveInputSchema, input);
  await staffCoverRpc(
    'staff:plan',
    'staff_gate_error_resolve',
    {
      p_query_id: values.queryId,
      p_resolution_note: values.resolutionNote,
      p_request_id: requestId,
    },
    z.unknown(),
    'Could not resolve the gate query.',
    { requestId, write: true },
  );
}

export async function exportStaffVisits(
  periodId: string,
  month: string,
  requestId: string,
) {
  const { context, societyId } = await getStaffCoverContext(
    'staff:visits',
    false,
    requestId,
  );
  await enforceRateLimit(
    'exportsUserHourly',
    context.userId,
    context.requestId,
  );
  return staffRpc(
    context,
    'staff_visits_export_rows',
    { p_society_id: societyId, p_period_id: periodId, p_month: month },
    staffVisitsExportRowsSchema,
    'Could not export helper visits.',
  );
}
