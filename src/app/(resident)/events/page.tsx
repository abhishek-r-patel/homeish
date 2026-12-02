// Show the resident's upcoming or past events with each home's RSVP state.
import { EventRouteState } from '@/modules/event/components/shared';
import { ResidentEventListView } from '@/modules/event/components/resident';
import { getEventMemberList } from '@/modules/event/server/operations';
import { loadEventPage } from '@/modules/event/server/page-access';
import { eventMemberFilterSchema } from '@/modules/event/schemas/validation';

export const metadata = {
  title: 'Events | Homeish',
  robots: { index: false, follow: false },
};

export default async function ResidentEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view } = await searchParams;
  const filter = eventMemberFilterSchema.parse(
    typeof view === 'string' ? view : null,
  );
  const result = await loadEventPage(['resident'], () =>
    getEventMemberList(filter),
  );
  if (result.state) {
    return (
      <EventRouteState
        kind={result.state}
        returnHref="/home"
        retryHref="/events"
      />
    );
  }
  return <ResidentEventListView list={result.data} filter={filter} />;
}
