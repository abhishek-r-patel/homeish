// Load administrator and member meeting workspaces through authorized RPCs.
import 'server-only';
import { createRequestId } from '../../../core/errors';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import {
  meetingAdminGetSchema,
  meetingAdminListSchema,
  meetingAgendaDurationsSchema,
  meetingInviteeOptionsSchema,
  meetingListFilterSchema,
  meetingMemberGetSchema,
  meetingMemberListSchema,
  meetingMyActionsSchema,
  meetingOwnerOptionsSchema,
  normalizeMeetingSettings,
} from '../schemas/validation';
import {
  meetingIdInputSchema,
  meetingOwnerSearchInputSchema,
} from '../schemas/input-validation';
import { meetingAgendaTemplatesSchema } from '../schemas/template-validation';
import {
  callMeetingRpc,
  getActionContext,
  getContext,
  isManagement,
} from './operation-support';
export async function getMeetingAdminList(status: unknown = null) {
  const { context, societyId } = await getContext('meeting:list');
  const filter = meetingListFilterSchema.parse(status);
  const list = await callMeetingRpc(
    context,
    'meeting_admin_list',
    {
      p_society_id: societyId,
      p_status: filter,
      p_limit: 100,
      p_offset: 0,
    },
    meetingAdminListSchema,
    'Could not load meetings. Refresh and retry.',
  );
  return { ...list, canManage: context.roles.includes('admin') };
}

export async function getMeetingAdminDetail(meetingId: unknown) {
  const { context, societyId } = await getContext('meeting:list');
  const values = parseModuleInput(meetingIdInputSchema, { meetingId });
  const [detail, durations] = await Promise.all([
    callMeetingRpc(
      context,
      'meeting_admin_get',
      { p_society_id: societyId, p_meeting_id: values.meetingId },
      meetingAdminGetSchema,
      'Could not load this meeting. Refresh and retry.',
    ),
    callMeetingRpc(
      context,
      'meeting_agenda_durations_get',
      { p_society_id: societyId, p_meeting_id: values.meetingId },
      meetingAgendaDurationsSchema,
      'Could not load agenda timings. Refresh and retry.',
    ),
  ]);
  const durationById = new Map(
    durations.map((item) => [item.id, item.durationMinutes]),
  );
  return {
    ...detail,
    agenda: detail.agenda.map((item) => ({
      ...item,
      durationMinutes: durationById.get(item.id) ?? null,
    })),
    settings: normalizeMeetingSettings(detail.settings ?? {}),
    canManage: context.roles.includes('admin'),
    canWriteMinutes: isManagement(context),
    pollEnabled: context.enabledModules.has('poll'),
    documentEnabled: context.enabledModules.has('document'),
  };
}

export async function getMeetingInviteeOptions() {
  const { context, societyId } = await getContext('meeting:manage');
  return callMeetingRpc(
    context,
    'meeting_invitee_options',
    { p_society_id: societyId },
    meetingInviteeOptionsSchema,
    'Could not load units and committee members. Refresh and retry.',
  );
}

export async function getMeetingAgendaTemplates() {
  const { context, societyId } = await getContext('meeting:manage');
  return callMeetingRpc(
    context,
    'meeting_agenda_templates_get',
    { p_society_id: societyId, p_meeting_type: null },
    meetingAgendaTemplatesSchema,
    'Could not load agenda templates. Refresh and retry.',
  );
}

export async function searchMeetingOwners(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    false,
    requestId,
  );
  const values = parseModuleInput(meetingOwnerSearchInputSchema, input);
  const result = await callMeetingRpc(
    context,
    'meeting_owner_options',
    { p_society_id: societyId, p_search: values.search, p_limit: 50 },
    meetingOwnerOptionsSchema,
    'Could not search members. Refresh and retry.',
  );
  return result.items;
}

export async function getMeetingMemberList() {
  const { context, societyId } = await getContext('meeting:attend');
  return callMeetingRpc(
    context,
    'meeting_member_list',
    { p_society_id: societyId },
    meetingMemberListSchema,
    'Could not load meetings. Refresh and retry.',
  );
}

export async function getMeetingMemberDetail(meetingId: unknown) {
  const { context, societyId } = await getContext('meeting:attend');
  const values = parseModuleInput(meetingIdInputSchema, { meetingId });
  return callMeetingRpc(
    context,
    'meeting_member_get',
    { p_society_id: societyId, p_meeting_id: values.meetingId },
    meetingMemberGetSchema,
    'Could not load this meeting. Refresh and retry.',
  );
}

export async function getMyMeetingActions() {
  const { context, societyId } = await getActionContext(
    false,
    createRequestId(),
  );
  const result = await callMeetingRpc(
    context,
    'meeting_my_actions',
    { p_society_id: societyId },
    meetingMyActionsSchema,
    'Could not load your action items. Refresh and retry.',
  );
  return result.items;
}
