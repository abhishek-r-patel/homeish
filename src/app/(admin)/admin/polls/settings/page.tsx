// Configure the society default for tenant representative eligibility.
import { PollRouteState } from '@/modules/poll/components/shared';
import { PollSettingsView } from '@/modules/poll/components/admin-settings';
import { updatePollSettingsAction } from '@/app/(admin)/admin/polls/actions';
import { getPollSettings } from '@/modules/poll/server/poll-read-operations';
import { loadPollPage } from '@/modules/poll/server/page-access';

export const metadata = {
  title: 'Poll Settings | Homeish',
  robots: { index: false, follow: false },
};

export default async function AdminPollSettingsPage() {
  const result = await loadPollPage(['admin'], getPollSettings);
  if (result.state) {
    return (
      <PollRouteState
        kind={result.state}
        returnHref="/admin/polls"
        retryHref="/admin/polls/settings"
      />
    );
  }
  return (
    <PollSettingsView
      settings={result.data}
      action={updatePollSettingsAction}
    />
  );
}
