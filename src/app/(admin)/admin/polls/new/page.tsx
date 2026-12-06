// Create a public poll or private election draft.
import { PollRouteState } from '@/modules/poll/components/shared';
import { NewPollView } from '@/modules/poll/components/admin';
import { createPollDraftAction } from '@/app/(admin)/admin/polls/actions';
import { loadPollPage } from '@/modules/poll/server/page-access';

export const metadata = {
  title: 'New Poll | Homeish',
  robots: { index: false, follow: false },
};

export default async function NewPollPage() {
  const result = await loadPollPage(['admin'], async () => true);
  if (result.state) {
    return <PollRouteState kind={result.state} returnHref="/admin/polls" />;
  }
  return <NewPollView action={createPollDraftAction} />;
}
