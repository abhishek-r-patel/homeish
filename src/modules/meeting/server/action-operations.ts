// Save meeting action items and record owner progress through authorized RPCs.
import 'server-only';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import {
  meetingActionSaveInputSchema,
  meetingActionStatusInputSchema,
} from '../schemas/input-validation';
import {
  meetingActionResultSchema,
  meetingActionStatusResultSchema,
} from '../schemas/result-validation';
import {
  callMeetingRpc,
  getActionContext,
  getContext,
  pushFor,
} from './operation-support';
export async function saveMeetingAction(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingActionSaveInputSchema, input);
  const result = await callMeetingRpc(
    context,
    'meeting_action_save',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_action_id: values.actionId,
      p_expected_version: values.expectedVersion,
      p_action: values.action,
      p_request_id: context.requestId,
    },
    meetingActionResultSchema,
    'The action item was not saved. Refresh and retry.',
  );
  await pushFor(context);
  return result;
}

export async function setMeetingActionStatus(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getActionContext(true, requestId);
  const values = parseModuleInput(meetingActionStatusInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_action_status_set',
    {
      p_society_id: societyId,
      p_action_id: values.actionId,
      p_expected_version: values.expectedVersion,
      p_status: values.status,
      p_note: values.note,
      p_request_id: context.requestId,
    },
    meetingActionStatusResultSchema,
    'The action item was not updated. Refresh and retry.',
  );
}
