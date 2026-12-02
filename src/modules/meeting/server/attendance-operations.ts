// Record administrator and resident meeting attendance through authorized RPCs.
import 'server-only';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import {
  meetingAttendanceRemoveInputSchema,
  meetingAttendanceSetInputSchema,
  meetingSelfCheckinInputSchema,
} from '../schemas/input-validation';
import {
  meetingAttendanceRemoveResultSchema,
  meetingAttendanceResultSchema,
  meetingSelfCheckinResultSchema,
} from '../schemas/result-validation';
import { callMeetingRpc, getContext } from './operation-support';
export async function setMeetingAttendance(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingAttendanceSetInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_attendance_set',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_attendee_id: values.attendeeId,
      p_mode: values.mode,
      p_proxy_name: values.proxyName,
      p_request_id: context.requestId,
    },
    meetingAttendanceResultSchema,
    'Attendance was not saved. Refresh and retry.',
  );
}

export async function removeMeetingAttendance(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingAttendanceRemoveInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_attendance_remove',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_attendee_id: values.attendeeId,
      p_request_id: context.requestId,
    },
    meetingAttendanceRemoveResultSchema,
    'Attendance was not removed. Refresh and retry.',
  );
}

export async function selfCheckInToMeeting(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:attend',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingSelfCheckinInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_self_checkin',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_unit_id: values.unitId,
      p_request_id: context.requestId,
    },
    meetingSelfCheckinResultSchema,
    'Check-in was not recorded. Refresh and retry.',
  );
}
