// Let administrators create a meeting draft with agenda and invitees.
import { MeetingRouteState } from '@/modules/meeting/components/shared';
import { MeetingEditor } from '@/modules/meeting/components/editor';
import {
  archiveMeetingAgendaTemplateAction,
  createMeetingAction,
  saveMeetingAgendaTemplateAction,
} from '@/app/(admin)/admin/meetings/server-actions';
import {
  getMeetingAgendaTemplates,
  getMeetingInviteeOptions,
} from '@/modules/meeting/server/operations';
import { getMeetingSettings } from '@/modules/meeting/server/settings-operations';
import { loadMeetingPage } from '@/modules/meeting/server/page-access';

export const metadata = {
  title: 'New meeting | Homeish',
  robots: { index: false, follow: false },
};

export default async function NewMeetingPage() {
  const result = await loadMeetingPage(['admin'], async () => {
    const [options, settings, templates] = await Promise.all([
      getMeetingInviteeOptions(),
      getMeetingSettings(),
      getMeetingAgendaTemplates(),
    ]);
    return { options, settings: settings.settings, templates: templates.items };
  });
  if (result.state) {
    return (
      <MeetingRouteState
        kind={result.state}
        returnHref="/admin/meetings"
        retryHref="/admin/meetings/new"
      />
    );
  }
  return (
    <MeetingEditor
      detail={null}
      options={result.data.options}
      settings={result.data.settings}
      templates={result.data.templates}
      templateSaveAction={saveMeetingAgendaTemplateAction}
      templateArchiveAction={archiveMeetingAgendaTemplateAction}
      action={createMeetingAction}
      now={new Date().toISOString()}
    />
  );
}
