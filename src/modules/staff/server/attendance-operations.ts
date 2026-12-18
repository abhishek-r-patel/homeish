// Handle staff unit blocks, society shifts and guard entry records.
import 'server-only';

import { z } from 'zod';
import { requireIdentifiedGuard } from '../../guards/server/operations';
import {
  staffCheckInSchema,
  staffCheckOutSchema,
  staffDayBlockSchema,
  staffMonthSchema,
  staffShiftSchema,
} from '../schemas/validation';
import {
  getStaffOperationContext,
  parseStaffInput,
  signStaffPhotos,
} from './operation-context';
import {
  readGateStaff,
  readStaffShiftAttendance,
  readStaffUnits,
  staffRpc,
} from './queries';
import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';

export async function blockStaffForToday(input: unknown, requestId: string) {
  const { context, societyId } = await getStaffOperationContext(
    'staff:day_block',
    true,
    requestId,
  );
  const parsed = parseStaffInput(staffDayBlockSchema, input);
  return staffRpc(
    context,
    'staff_resident_day_block',
    {
      p_society_id: societyId,
      p_staff_id: parsed.staffId,
      p_unit_id: parsed.unitId,
      p_request_id: context.requestId,
    },
    z.iso.date(),
    'Could not block staff access for today.',
  );
}

export async function getSocietyStaffAttendance(month: string) {
  const { context, societyId } = await getStaffOperationContext('staff:manage');
  const parsedMonth = parseStaffInput(staffMonthSchema, month);
  return readStaffShiftAttendance(context, societyId, parsedMonth);
}

export async function markSocietyStaffShift(input: unknown, requestId: string) {
  const { context, societyId } = await getStaffOperationContext(
    'staff:manage',
    true,
    requestId,
  );
  const parsed = parseStaffInput(staffShiftSchema, input);
  await staffRpc(
    context,
    'staff_shift_mark',
    {
      p_society_id: societyId,
      p_staff_id: parsed.staffId,
      p_attendance_date: parsed.attendanceDate,
      p_status: parsed.status,
      p_request_id: context.requestId,
    },
    z.unknown(),
    'Could not save society staff attendance.',
  );
}

export async function getGateStaffWorkspace(unitId?: string | null) {
  const { context, societyId } = await getStaffOperationContext('staff:gate');
  const guard = await requireIdentifiedGuard();
  const units = await readStaffUnits(context, societyId);
  const requestedUnitId = z.uuid().safeParse(unitId);
  const selectedUnitId =
    requestedUnitId.success &&
    units.some(({ id }) => id === requestedUnitId.data)
      ? requestedUnitId.data
      : (units[0]?.id ?? null);
  const staff = selectedUnitId
    ? await readGateStaff(context, societyId, selectedUnitId)
    : [];
  return {
    guard,
    units,
    staff: await signStaffPhotos(context, staff),
    unitId: selectedUnitId,
  };
}

export async function checkInDomesticStaff(input: unknown, requestId: string) {
  const { context, societyId } = await getStaffOperationContext(
    'staff:gate',
    true,
    requestId,
  );
  const parsed = parseStaffInput(staffCheckInSchema, input);
  const guard = await requireIdentifiedGuard();
  const attendanceId = await staffRpc(
    context,
    'staff_check_in_cover',
    {
      p_society_id: societyId,
      p_unit_id: parsed.unitId,
      p_staff_code: parsed.staffCode,
      p_guard_id: guard.id,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Could not record staff entry.',
  );
  await sendNotificationPushesForRequest(context.requestId).catch(() => {
    context.logger.warn('staff.push_dispatch_failed');
  });
  return attendanceId;
}

export async function checkOutDomesticStaff(input: unknown, requestId: string) {
  const { context, societyId } = await getStaffOperationContext(
    'staff:gate',
    true,
    requestId,
  );
  const parsed = parseStaffInput(staffCheckOutSchema, input);
  const guard = await requireIdentifiedGuard();
  await staffRpc(
    context,
    'staff_check_out_cover',
    {
      p_society_id: societyId,
      p_attendance_id: parsed.attendanceId,
      p_guard_id: guard.id,
      p_request_id: context.requestId,
    },
    z.unknown(),
    'Could not record staff exit.',
  );
  await sendNotificationPushesForRequest(context.requestId).catch(() => {
    context.logger.warn('staff.push_dispatch_failed');
  });
}
