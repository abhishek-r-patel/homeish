// Show authorized poll setup, participation, results and lifecycle actions.
import { notFound } from 'next/navigation';
import { PollRouteState } from '@/modules/poll/components/shared';
import { PollAdminDetailView } from '@/modules/poll/components/admin';
import type { PollAdminActions } from '@/modules/poll/components/admin-lifecycle';
import {
  activatePollAction,
  cancelPollAction,
  completePollEarlyAction,
  deletePollDraftAction,
  extendPollDeadlineAction,
  schedulePollAction,
  withdrawPollScheduleAction,
} from '@/app/(admin)/admin/polls/actions';
import {
  getPollAdminVote,
  getPollParticipation,
  getPollResults,
} from '@/modules/poll/server/poll-read-operations';
import { loadPollPage } from '@/modules/poll/server/page-access';
import { z } from 'zod';
import { getManagerPollAdvisoryResponse } from '@/modules/poll/server/advisory-responses';
import { PollAdvisoryResponseManager } from '@/modules/poll/components/advisory-response';

export const metadata = {
  title: 'Poll Details | Homeish',
  robots: { index: false, follow: false },
};

const actions: PollAdminActions = {
  activate: activatePollAction,
  schedule: schedulePollAction,
  withdraw: withdrawPollScheduleAction,
  extendDeadline: extendPollDeadlineAction,
  completeEarly: completePollEarlyAction,
  cancel: cancelPollAction,
  deleteDraft: deletePollDraftAction,
};

export default async function AdminPollDetailPage({
  params,
}: {
  params: Promise<{ voteId: string }>;
}) {
  const { voteId } = await params;
  if (!z.uuid().safeParse(voteId).success) notFound();
  const result = await loadPollPage(['admin', 'committee'], async () => {
    const detail = await getPollAdminVote(voteId);
    const hasOpened =
      detail.vote.activatedAt !== null ||
      detail.vote.status === 'active' ||
      detail.vote.status === 'completed';
    const hasResults =
      detail.vote.status === 'active' || detail.vote.status === 'completed';
    const [participation, results, advisory] = await Promise.all([
      hasOpened ? getPollParticipation(voteId) : null,
      hasResults ? getPollResults(voteId) : null,
      detail.vote.status === 'completed' && detail.vote.votingType === 'public'
        ? getManagerPollAdvisoryResponse(voteId)
        : null,
    ]);
    return { detail, participation, results, advisory };
  });
  if (result.state) {
    return (
      <PollRouteState
        kind={result.state}
        returnHref="/admin/polls"
        retryHref={`/admin/polls/${voteId}`}
      />
    );
  }
  return (
    <section className="grid min-w-0 gap-space-5">
      <PollAdminDetailView
        detail={result.data.detail}
        participation={result.data.participation}
        results={result.data.results}
        actions={actions}
      />
      {result.data.advisory ? (
        <PollAdvisoryResponseManager
          canPublish={result.data.advisory.canPublish}
          response={result.data.advisory.response}
          voteId={voteId}
        />
      ) : null}
    </section>
  );
}
