// List the administrator's or committee member's own meeting action items.
import { MeetingRouteState } from '@/modules/meeting/components/shared';
import { MyMeetingActionsView } from '@/modules/meeting/components/resident';
import { setMeetingActionStatusAction } from '@/app/(admin)/admin/meetings/server-actions';
import { getMyMeetingActions } from '@/modules/meeting/server/operations';
import { loadMeetingPage } from '@/modules/meeting/server/page-access';

export const metadata = {
  title: 'My Action Items | Homeish',
  robots: { index: false, follow: false },
};

export default async function AdminMeetingActionsPage() {
  const result = await loadMeetingPage(
    ['admin', 'committee'],
    getMyMeetingActions,
  );
  if (result.state) {
    return (
      <MeetingRouteState
        kind={result.state}
        returnHref="/admin/meetings"
        retryHref="/admin/meetings/actions"
      />
    );
  }
  return (
    <MyMeetingActionsView
      actions={result.data}
      statusAction={setMeetingActionStatusAction}
      meetingHrefBase="/admin/meetings"
      backHref="/admin/meetings"
    />
  );
}
