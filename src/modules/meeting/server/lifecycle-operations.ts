// Apply meeting agenda-template and lifecycle changes through authorized RPCs.
import 'server-only';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import {
  meetingCancelInputSchema,
  meetingCheckinSetInputSchema,
  meetingCreateInputSchema,
  meetingUpdateInputSchema,
  meetingVersionInputSchema,
} from '../schemas/input-validation';
import {
  meetingCheckinResultSchema,
  meetingDeletedResultSchema,
  meetingScheduleResultSchema,
  meetingUpdateResultSchema,
  meetingWriteResultSchema,
} from '../schemas/result-validation';
import {
  meetingAgendaTemplateArchiveInputSchema,
  meetingAgendaTemplateInputSchema,
  meetingAgendaTemplateArchiveResultSchema,
  meetingAgendaTemplateSaveResultSchema,
} from '../schemas/template-validation';
import { callMeetingRpc, getContext, pushFor } from './operation-support';
export async function saveMeetingAgendaTemplate(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingAgendaTemplateInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_agenda_template_save',
    {
      p_society_id: societyId,
      p_template_id: values.templateId,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_template: values.template,
      p_request_id: context.requestId,
    },
    meetingAgendaTemplateSaveResultSchema,
    'The agenda template was not saved. Check the details and retry.',
  );
}

export async function archiveMeetingAgendaTemplate(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(
    meetingAgendaTemplateArchiveInputSchema,
    input,
  );
  return callMeetingRpc(
    context,
    'meeting_agenda_template_archive',
    {
      p_society_id: societyId,
      p_template_id: values.templateId,
      p_expected_version: values.expectedVersion,
      p_archived: values.archived,
      p_request_id: context.requestId,
    },
    meetingAgendaTemplateArchiveResultSchema,
    'The agenda template was not updated. Refresh and retry.',
  );
}

export async function createMeeting(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingCreateInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_create',
    {
      p_society_id: societyId,
      p_client_request_id: values.clientRequestId,
      p_meeting: values.meeting,
      p_request_id: context.requestId,
    },
    meetingWriteResultSchema,
    'The meeting was not created. Check the details and retry.',
  );
}

export async function updateMeeting(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingUpdateInputSchema, input);
  const result = await callMeetingRpc(
    context,
    'meeting_update',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_expected_version: values.expectedVersion,
      p_meeting: values.meeting,
      p_request_id: context.requestId,
    },
    meetingUpdateResultSchema,
    'The meeting was not saved. Check the details and retry.',
  );
  await pushFor(context);
  return result;
}

export async function deleteMeetingDraft(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingVersionInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_draft_delete',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    meetingDeletedResultSchema,
    'The draft was not deleted. Refresh and retry.',
  );
}

export async function scheduleMeeting(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingVersionInputSchema, input);
  const result = await callMeetingRpc(
    context,
    'meeting_schedule',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    meetingScheduleResultSchema,
    'The meeting was not scheduled. Refresh and retry.',
  );
  await pushFor(context);
  return result;
}

export async function cancelMeeting(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingCancelInputSchema, input);
  const result = await callMeetingRpc(
    context,
    'meeting_cancel',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_expected_version: values.expectedVersion,
      p_reason: values.reason,
      p_request_id: context.requestId,
    },
    meetingWriteResultSchema,
    'The meeting was not cancelled. Refresh and retry.',
  );
  await pushFor(context);
  return result;
}

export async function setMeetingCheckin(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingCheckinSetInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_checkin_set',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_open: values.open,
      p_request_id: context.requestId,
    },
    meetingCheckinResultSchema,
    'Check-in was not changed. Refresh and retry.',
  );
}

export async function markMeetingHeld(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingVersionInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_mark_held',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    meetingWriteResultSchema,
    'The meeting was not marked as held. Refresh and retry.',
  );
}
