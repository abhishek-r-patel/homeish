// Read and manage staff profiles, registrations, settings and performance notes.
import 'server-only';
import { z } from 'zod';
import { AppError, createRequestId } from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import { canAdminEditAllModuleSettings } from '../../../core/modules/setting-access';
import {
  readStaff,
  readStaffAttendance,
  readStaffNotes,
  readStaffRegistrationSettings,
  readStaffTimezone,
  readStaffUnits,
  staffRpc,
} from './queries';
import {
  DEFAULT_STAFF_SETTINGS,
  residentStaffRegistrationSchema,
  staffAdminSaveSchema,
  staffNoteDeleteSchema,
  staffNoteSaveSchema,
  staffRegistrationResultSchema,
  staffReviewSchema,
  staffSettingsSchema,
  type StaffAttendance,
  type StaffNote,
} from '../schemas/validation';
import {
  getStaffOperationContext,
  parseStaffInput,
  removeStaffPhoto,
  signStaffPhotos,
  verifyStaffPhoto,
} from './operation-context';

export async function getStaffWorkspace() {
  const requestId = createRequestId();
  const context = await buildRequestContext(requestId);
  const isAdmin = context.roles.includes('admin');
  const isResident = context.roles.includes('resident');
  // Committee members reach the directory only through the notes permission (D-68).
  authorizeRequest(context, {
    moduleKey: 'staff',
    permission: isAdmin || isResident ? 'staff:list' : 'staff:notes:read',
    write: false,
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  const societyId = context.societyId;
  const [staff, units, timezone] = await Promise.all([
    readStaff(context, societyId),
    isAdmin || isResident
      ? readStaffUnits(context, societyId)
      : Promise.resolve([]),
    readStaffTimezone(context, societyId),
  ]);
  const month = monthInTimezone(timezone);
  const attendanceEntries: Array<[string, StaffAttendance[]]> = isResident
    ? await Promise.all(
        staff
          .filter(({ staff_type }) => staff_type === 'domestic')
          .map(async ({ id }): Promise<[string, StaffAttendance[]]> => [
            id,
            await readStaffAttendance(context, societyId, id, month),
          ]),
      )
    : [];
  const attendanceByStaffId = Object.fromEntries(attendanceEntries);
  const canReadNotes = isAdmin || context.roles.includes('committee');
  const noteEntries: Array<[string, StaffNote[]]> = canReadNotes
    ? await Promise.all(
        staff
          .filter(({ staff_type }) => staff_type === 'society')
          .map(async ({ id }): Promise<[string, StaffNote[]]> => [
            id,
            await readStaffNotes(context, societyId, id),
          ]),
      )
    : [];
  return {
    societyId,
    staff: await signStaffPhotos(context, staff),
    units,
    attendanceByStaffId,
    notesByStaffId: Object.fromEntries(noteEntries),
    month,
    timezone,
    canManage: isAdmin,
    canReadNotes,
  };
}

export async function getStaffSettings() {
  const { context, societyId } = await getStaffOperationContext(
    'staff:settings:manage',
  );
  const rawSettings = await readStaffRegistrationSettings(context, societyId);
  const settings = staffSettingsSchema.parse(rawSettings);
  return {
    residentApprovalRequired:
      settings.resident_approval_required ??
      DEFAULT_STAFF_SETTINGS.resident_approval_required,
    canManage: await canAdminEditAllModuleSettings('staff', context),
  };
}

export async function updateStaffSettings(input: unknown, requestId: string) {
  const { context, societyId } = await getStaffOperationContext(
    'staff:settings:manage',
    true,
    requestId,
  );
  const parsed = parseStaffInput(
    z.object({ residentApprovalRequired: z.boolean() }).strict(),
    input,
  );
  await staffRpc(
    context,
    'staff_settings_update',
    {
      p_society_id: societyId,
      p_resident_approval_required: parsed.residentApprovalRequired,
      p_request_id: context.requestId,
    },
    z.unknown(),
    'Could not update staff settings.',
  );
}

export async function registerDomesticStaff(input: unknown, requestId: string) {
  const { context, societyId } = await getStaffOperationContext(
    'staff:register',
    true,
    requestId,
  );
  const parsed = parseStaffInput(residentStaffRegistrationSchema, input);
  await verifyStaffPhoto(context, societyId, parsed.photoPath, true, true);
  const result = await staffRpc(
    context,
    'staff_resident_register',
    {
      p_society_id: societyId,
      p_unit_id: parsed.unitId,
      p_full_name: parsed.fullName,
      p_phone: parsed.phone,
      p_photo_path: parsed.photoPath,
      p_id_type: parsed.idType,
      p_id_last_four: parsed.idLastFour,
      p_job_role: parsed.jobRole,
      p_police_verified: parsed.policeVerified,
      p_request_id: parsed.requestId,
      p_request_trace: context.requestId,
    },
    staffRegistrationResultSchema,
    'Could not register domestic staff.',
  );
  if (parsed.photoPath) {
    const savedStaff = await readStaff(context, societyId);
    if (
      !savedStaff.some(
        ({ id, photo_path }) =>
          id === result.staff_id && photo_path === parsed.photoPath,
      )
    ) {
      await removeStaffPhoto(context, parsed.photoPath);
    }
  }
  return {
    ...result,
    message:
      result.status === 'pending'
        ? 'Staff registration submitted for administrator review.'
        : 'Staff registration saved.',
  };
}

export async function saveStaff(input: unknown, requestId: string) {
  const { context, societyId } = await getStaffOperationContext(
    'staff:manage',
    true,
    requestId,
  );
  const parsed = parseStaffInput(staffAdminSaveSchema, input);
  await verifyStaffPhoto(context, societyId, parsed.photoPath, true, false);
  const previous = parsed.staffId
    ? (await readStaff(context, societyId)).find(
        ({ id }) => id === parsed.staffId,
      )
    : undefined;
  if (parsed.staffId && !previous) throw new AppError('NOT_FOUND');
  const staffId = await staffRpc(
    context,
    'staff_admin_save',
    {
      p_society_id: societyId,
      p_staff_id: parsed.staffId,
      p_staff_type: parsed.staffType,
      p_full_name: parsed.fullName,
      p_phone: parsed.phone,
      p_photo_path: parsed.photoPath,
      p_id_type: parsed.idType,
      p_id_last_four: parsed.idLastFour,
      p_job_role: parsed.jobRole,
      p_police_verified: parsed.policeVerified,
      p_status: parsed.status,
      p_unit_ids: parsed.unitIds,
      p_request_id: context.requestId,
      p_department: parsed.department,
      p_designation: parsed.designation,
      p_employment_type: parsed.employmentType,
      p_joining_date: parsed.joiningDate,
      p_weekly_off: parsed.weeklyOff,
      p_employment_status: parsed.employmentStatus,
      p_exit_date: parsed.exitDate,
    },
    z.uuid(),
    'Could not save staff details.',
  );
  if (previous?.photo_path && previous.photo_path !== parsed.photoPath) {
    await removeStaffPhoto(context, previous.photo_path);
  }
  return staffId;
}

export async function saveStaffNote(input: unknown, requestId: string) {
  const { context, societyId } = await getStaffOperationContext(
    'staff:notes:manage',
    true,
    requestId,
  );
  const parsed = parseStaffInput(staffNoteSaveSchema, input);
  return staffRpc(
    context,
    'staff_note_save',
    {
      p_society_id: societyId,
      p_note_id: parsed.noteId,
      p_staff_id: parsed.staffId,
      p_note_date: parsed.noteDate,
      p_category: parsed.category,
      p_rating: parsed.rating,
      p_note: parsed.note,
      p_action: parsed.action,
      p_follow_up_date: parsed.followUpDate,
      p_status: parsed.status,
      p_expected_updated_at: parsed.expectedUpdatedAt,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'Could not save the staff note.',
  );
}

export async function deleteStaffNote(input: unknown, requestId: string) {
  const { context, societyId } = await getStaffOperationContext(
    'staff:notes:manage',
    true,
    requestId,
  );
  const parsed = parseStaffInput(staffNoteDeleteSchema, input);
  await staffRpc(
    context,
    'staff_note_delete',
    {
      p_society_id: societyId,
      p_note_id: parsed.noteId,
      p_request_id: context.requestId,
    },
    z.unknown(),
    'Could not delete the staff note.',
  );
}

export async function reviewStaffRegistration(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getStaffOperationContext(
    'staff:review',
    true,
    requestId,
  );
  const parsed = parseStaffInput(staffReviewSchema, input);
  await staffRpc(
    context,
    'staff_review_link',
    {
      p_society_id: societyId,
      p_link_id: parsed.linkId,
      p_decision: parsed.decision,
      p_request_id: context.requestId,
    },
    z.unknown(),
    'Could not review the staff registration.',
  );
}

function monthInTimezone(timezone: string) {
  const parts = new Intl.DateTimeFormat('en', {
    month: '2-digit',
    timeZone: timezone,
    year: 'numeric',
  }).formatToParts(new Date());
  const year = parts.find(({ type }) => type === 'year')?.value;
  const month = parts.find(({ type }) => type === 'month')?.value;
  if (!year || !month)
    throw new Error('Could not determine the society month.');
  return `${year}-${month}-01`;
}
