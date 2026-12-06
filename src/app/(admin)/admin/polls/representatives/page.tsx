// Let administrators manage voting representatives for active units.
import { PollRouteState } from '@/modules/poll/components/shared';
import { PollRepresentativesView } from '@/modules/poll/components/resident';
import { setPollRepresentativeAction } from '@/app/(admin)/admin/polls/actions';
import { getPollRepresentatives } from '@/modules/poll/server/poll-read-operations';
import { loadPollPage } from '@/modules/poll/server/page-access';

export const metadata = {
  title: 'Voting Representatives | Homeish',
  robots: { index: false, follow: false },
};

export default async function AdminPollRepresentativesPage() {
  const result = await loadPollPage(['admin'], getPollRepresentatives);
  if (result.state) {
    return (
      <PollRouteState
        kind={result.state}
        returnHref="/admin/polls"
        retryHref="/admin/polls/representatives"
      />
    );
  }
  return (
    <PollRepresentativesView
      representatives={result.data}
      action={setPollRepresentativeAction}
    />
  );
}
