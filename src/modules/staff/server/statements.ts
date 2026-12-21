// Run P71A shift actual, dispute, month-close and agency comparison operations.
import 'server-only';

import { z } from 'zod';
import { enforceRateLimit } from '../../../core/rate-limit';
import {
  staffComparisonInputSchema,
  staffComparisonSchema,
  staffDisputeDecideInputSchema,
  staffDisputeInputSchema,
  staffMonthInputSchema,
  staffMonthReviewSchema,
  staffMonthVersionInputSchema,
  staffNoWorkExpectedInputSchema,
  staffShiftCorrectInputSchema,
  staffShiftMarkInputSchema,
  staffShiftRegisterSchema,
  staffStatementRowsSchema,
} from '../schemas/cover';
import {
  getStaffCoverContext,
  parseCoverInput,
  staffCoverRpc,
} from './cover-access';
import { staffRpc } from './queries';

export async function getStaffShiftRegister(weekStart: string) {
  return (
    await staffCoverRpc(
      'staff:record',
      'staff_shift_register',
      { p_week_start: weekStart },
      staffShiftRegisterSchema,
      'Could not load the shift register.',
    )
  ).result;
}

export async function markStaffShiftActual(input: unknown, requestId: string) {
  const values = parseCoverInput(staffShiftMarkInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:record',
      'staff_shift_mark_cover',
      {
        p_shift_id: values.shiftId,
        p_status: values.status,
        p_actual_started_at: values.actualStartedAt,
        p_actual_finished_at: values.actualFinishedAt,
        p_reason: values.reason,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not save the shift actual.',
      { requestId, write: true },
    )
  ).result;
}

export async function raiseStaffDispute(input: unknown, requestId: string) {
  const values = parseCoverInput(staffDisputeInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:record',
      'staff_dispute_raise',
      {
        p_shift_mark_id: values.shiftMarkId,
        p_reason: values.reason,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not raise the attendance discrepancy.',
      { requestId, write: true },
    )
  ).result;
}

export async function correctStaffShift(input: unknown, requestId: string) {
  const values = parseCoverInput(staffShiftCorrectInputSchema, input);
  await staffCoverRpc(
    'staff:sign',
    'staff_shift_correct',
    {
      p_shift_mark_id: values.shiftMarkId,
      p_status: values.status,
      p_actual_started_at: values.actualStartedAt,
      p_actual_finished_at: values.actualFinishedAt,
      p_reason: values.reason,
      p_request_id: requestId,
    },
    z.unknown(),
    'Could not correct the shift actual.',
    { requestId, write: true },
  );
}

export async function decideStaffDispute(input: unknown, requestId: string) {
  const values = parseCoverInput(staffDisputeDecideInputSchema, input);
  await staffCoverRpc(
    'staff:sign',
    'staff_dispute_decide',
    {
      p_query_id: values.queryId,
      p_resolution: values.resolution,
      p_request_id: requestId,
    },
    z.unknown(),
    'Could not resolve the attendance discrepancy.',
    { requestId, write: true },
  );
}

export async function getStaffMonthReview(month: string) {
  return (
    await staffCoverRpc(
      'staff:summary',
      'staff_month_review',
      { p_month: month },
      staffMonthReviewSchema,
      'Could not load the monthly staff statement.',
    )
  ).result;
}

export async function recordNoWorkExpected(input: unknown, requestId: string) {
  const values = parseCoverInput(staffNoWorkExpectedInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:sign',
      'staff_no_work_expected_save',
      {
        p_staff_id: values.staffId,
        p_dates: values.dates,
        p_reason: values.reason,
        p_request_id: requestId,
      },
      z.number().int().nonnegative(),
      'Could not record No Work Expected.',
      { requestId, write: true },
    )
  ).result;
}

export async function signStaffMonth(input: unknown, requestId: string) {
  const values = parseCoverInput(staffMonthInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:sign',
      'staff_month_sign',
      { p_month: values.month, p_request_id: requestId },
      z.uuid(),
      'Could not sign the monthly staff statement.',
      { requestId, write: true },
    )
  ).result;
}

export async function reopenStaffMonth(input: unknown, requestId: string) {
  const values = parseCoverInput(staffMonthVersionInputSchema, input);
  await staffCoverRpc(
    'staff:sign',
    'staff_month_reopen',
    {
      p_month_version_id: values.monthVersionId,
      p_reason: values.reason,
      p_request_id: requestId,
    },
    z.unknown(),
    'Could not reopen the monthly staff statement.',
    { requestId, write: true },
  );
}

export async function exportStaffStatement(
  monthVersionId: string,
  requestId: string,
) {
  const { context, societyId } = await getStaffCoverContext(
    'staff:export',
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
    'staff_statement_export_rows',
    {
      p_society_id: societyId,
      p_month_version_id: monthVersionId,
    },
    staffStatementRowsSchema,
    'Could not export the signed staff statement.',
  );
}

export async function getStaffAgencyComparison(input: unknown) {
  const values = parseCoverInput(staffComparisonInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:export',
      'vendor_attendance_compare',
      { p_contract_id: values.contractId, p_month: values.month },
      staffComparisonSchema,
      'Could not compare attendance with the agency check.',
    )
  ).result;
}

export async function saveAttendanceComparisonBasis(
  input: {
    contractId: string;
    basis: 'worker_day' | 'attended_shift';
  },
  requestId: string,
) {
  const values = z
    .object({
      contractId: z.uuid(),
      basis: z.enum(['worker_day', 'attended_shift']),
    })
    .strict()
    .parse(input);
  await staffCoverRpc(
    'staff:sign',
    'vendor_attendance_basis_save',
    {
      p_contract_id: values.contractId,
      p_basis: values.basis,
      p_request_id: requestId,
    },
    z.unknown(),
    'Could not save the agency comparison basis.',
    { requestId, write: true },
  );
}
