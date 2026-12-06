// Show the administrator and committee events workspace with a status filter.
import { EventRouteState } from '@/modules/event/components/shared';
import { EventAdminListView } from '@/modules/event/components/admin';
import { getEventAdminList } from '@/modules/event/server/operations';
import { loadEventPage } from '@/modules/event/server/page-access';
import { eventAdminFilterSchema } from '@/modules/event/schemas/validation';

export const metadata = {
  title: 'Events | Homeish',
  robots: { index: false, follow: false },
};

export default async function AdminEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string | string[] }>;
}) {
  const { filter: rawFilter } = await searchParams;
  const filter = eventAdminFilterSchema.parse(
    typeof rawFilter === 'string' ? rawFilter : null,
  );
  const result = await loadEventPage(['admin', 'committee'], () =>
    getEventAdminList(filter),
  );
  if (result.state) {
    return (
      <EventRouteState
        kind={result.state}
        returnHref="/admin"
        retryHref="/admin/events"
      />
    );
  }
  return <EventAdminListView workspace={result.data} filter={filter} />;
}
