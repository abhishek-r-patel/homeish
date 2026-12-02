// Read and update society-specific meeting notice and quorum settings.
import 'server-only';
import { z } from 'zod';
import { parseModuleInput } from '../../../core/db/validated-rpc';
import { canAdminEditAllModuleSettings } from '../../../core/modules/setting-access';
import {
  meetingSettingsInputSchema,
  normalizeMeetingSettings,
} from '../schemas/validation';
import { callMeetingRpc, getContext } from './operation-support';
export async function getMeetingSettings() {
  const { context, societyId } = await getContext('meeting:list');
  const settings = await callMeetingRpc(
    context,
    'meeting_settings_get',
    { p_society_id: societyId },
    z.unknown(),
    'Could not load meeting settings. Refresh and retry.',
  );
  return {
    settings: normalizeMeetingSettings(settings),
    canManage:
      context.roles.includes('admin') &&
      (await canAdminEditAllModuleSettings('meeting', context)),
  };
}
export async function updateMeetingSettings(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'meeting:manage',
    true,
    requestId,
  );
  const settings = parseModuleInput(meetingSettingsInputSchema, input);
  const result = await callMeetingRpc(
    context,
    'meeting_settings_update',
    {
      p_society_id: societyId,
      p_settings: settings,
      p_request_id: context.requestId,
    },
    z.unknown(),
    'Meeting settings were not saved. Check the values and retry.',
  );
  return normalizeMeetingSettings(result);
}
