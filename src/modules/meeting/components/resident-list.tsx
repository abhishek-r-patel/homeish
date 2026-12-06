// Render the resident meeting list and classify upcoming meetings.
'use client';
import { EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { ListItem } from '@/components/ui/record-display';
import type { MeetingMemberList } from '@/modules/meeting/schemas/validation';
import { formatMeetingDateTime } from './shared';
export function isUpcoming(
  meeting: { status: string; endsAt: string | null },
  now: string,
) {
  return (
    meeting.status === 'scheduled' &&
    meeting.endsAt !== null &&
    new Date(meeting.endsAt).getTime() >= new Date(now).getTime()
  );
}

type ListMeeting = MeetingMemberList['meetings'][number];

export function MeetingList({
  meetings,
  emptyTitle,
  emptyDescription,
}: {
  meetings: ListMeeting[];
  emptyTitle: string;
  emptyDescription: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  if (meetings.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }
  return (
    <ul className="grid gap-space-2">
      {meetings.map((meeting) => (
        <li key={meeting.id}>
          <ListItem
            href={`/meetings/${meeting.id}`}
            title={<span className="break-words">{meeting.title}</span>}
            secondary={`${formatMeetingDateTime(meeting.startsAt, locale)} IST${meeting.minutesPublished ? ` · ${t('Minutes')}` : ''}`}
            status={`meeting.${meeting.status}`}
          />
        </li>
      ))}
    </ul>
  );
}
