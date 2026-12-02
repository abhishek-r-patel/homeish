// Save and publish meeting minutes and manage optional Documents copies.
import 'server-only';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import { AppError } from '../../../core/errors';
import { getDocumentWorkspace } from '../../document/server/operations';
import {
  copyMinutesToDocuments,
  defaultMinutesFolderId,
  eligibleMinutesFolders,
} from './document-copy';
import {
  meetingDocumentCopyInputSchema,
  meetingMinutesPublishInputSchema,
  meetingMinutesSaveInputSchema,
} from '../schemas/input-validation';
import {
  meetingMinutesPublishResultSchema,
  meetingMinutesSaveResultSchema,
} from '../schemas/result-validation';
import { callMeetingRpc, getContext, pushFor } from './operation-support';
export async function getMeetingDocumentFolders(
  meetingType: 'agm' | 'sgm' | 'committee',
) {
  const { context } = await getContext('meeting:manage');
  if (!context.enabledModules.has('document')) {
    return { folders: [], defaultFolderId: null };
  }
  try {
    const workspace = await getDocumentWorkspace();
    return {
      folders: eligibleMinutesFolders(workspace.folders, meetingType).map(
        ({ id, name }) => ({ id, name }),
      ),
      defaultFolderId: defaultMinutesFolderId(workspace.folders, meetingType),
    };
  } catch (error) {
    if (error instanceof AppError) {
      context.logger.warn('meeting.document_folders_unavailable', {
        errorCode: error.code,
      });
      return { folders: [], defaultFolderId: null };
    }
    throw error;
  }
}

export async function saveMeetingMinutes(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:minutes',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingMinutesSaveInputSchema, input);
  return callMeetingRpc(
    context,
    'meeting_minutes_save',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_expected_version: values.expectedVersion,
      p_body: values.body,
      p_request_id: context.requestId,
    },
    meetingMinutesSaveResultSchema,
    'The minutes were not saved. Refresh and retry.',
  );
}

export async function publishMeetingMinutes(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingMinutesPublishInputSchema, input);
  const published = await callMeetingRpc(
    context,
    'meeting_minutes_publish',
    {
      p_society_id: societyId,
      p_meeting_id: values.meetingId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    meetingMinutesPublishResultSchema,
    'The minutes were not published. Refresh and retry.',
  );
  await pushFor(context);
  const copy = context.enabledModules.has('document')
    ? await copyMinutesToDocuments({
        context,
        societyId,
        meetingId: values.meetingId,
        folderId: values.folderId,
        requestId: context.requestId,
      })
    : ({ copied: false, reason: 'document_disabled' } as const);
  if (copy.copied) await pushFor(context);
  return { ...published, copy };
}

export async function retryMeetingMinutesCopy(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(meetingDocumentCopyInputSchema, input);
  const copy = await copyMinutesToDocuments({
    context,
    societyId,
    meetingId: values.meetingId,
    folderId: values.folderId,
    requestId: context.requestId,
  });
  if (copy.copied) await pushFor(context);
  return copy;
}
