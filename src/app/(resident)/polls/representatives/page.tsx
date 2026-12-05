// Let a resident owner choose eligible representatives for their own units.
import { PollRouteState } from '@/modules/poll/components/shared';
import { PollRepresentativesView } from '@/modules/poll/components/resident';
import { setOwnPollRepresentativeAction } from '@/app/(resident)/polls/actions';
import { getPollRepresentatives } from '@/modules/poll/server/poll-read-operations';
import { loadPollPage } from '@/modules/poll/server/page-access';

export const metadata = {
  title: 'Voting Representatives | Homeish',
  robots: { index: false, follow: false },
};

export default async function ResidentPollRepresentativesPage() {
  const result = await loadPollPage(['resident'], getPollRepresentatives);
  if (result.state) {
    return (
      <PollRouteState
        kind={result.state}
        returnHref="/polls"
        retryHref="/polls/representatives"
      />
    );
  }
  return (
    <PollRepresentativesView
      representatives={result.data}
      action={setOwnPollRepresentativeAction}
    />
  );
}
