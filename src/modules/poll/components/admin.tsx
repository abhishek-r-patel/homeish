// Render the regular poll administration list, details and draft entry screen.
'use client';
import { EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card, ListItem } from '@/components/ui/record-display';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  pollWriteResultSchema,
  type PollAdminList,
  type PollAdminVote,
  type PollParticipation,
  type PollResults,
} from '@/modules/poll/schemas/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PollLifecycle, type PollAdminActions } from './admin-lifecycle';
import {
  PollParticipationView,
  PollResultsView,
  PollStatus,
  formatPollDateTime,
} from './shared';

const READINESS_MESSAGES: Readonly<Record<string, string>> = {
  title_missing: 'Add a poll title.',
  closes_at_missing: 'Choose a closing time.',
  closes_at_too_soon: 'The vote must stay open for at least five minutes.',
  closes_at_too_far: 'The closing time must be within one year.',
  opens_at_invalid: 'Choose a valid opening time before closing.',
  options_too_few: 'Add at least two different options.',
  option_limit_invalid: 'Set a valid selection limit.',
  offices_missing: 'Add at least one office.',
  office_without_candidates: 'Every office needs at least one candidate.',
  instructions_missing: 'Add instructions for this private election.',
  electorate_empty: 'No eligible voting units were found.',
};

export function PollAdminListView({ workspace }: { workspace: PollAdminList }) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <section className="grid min-w-0 gap-space-4">
      <div className="flex flex-wrap items-start justify-between gap-space-3">
        <div className="grid gap-space-1">
          <h1 className="text-title font-semibold">{t('Polls')}</h1>
          <p className="text-body text-ink-muted">
            {t(
              'Manage society polls and elections. Committee members can review but not edit.',
            )}
          </p>
        </div>
        {workspace.canManage ? (
          <Link
            className="inline-flex min-h-12 items-center justify-center rounded-md bg-brand px-space-4 text-body-strong text-on-brand outline-none hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            href="/admin/polls/new"
          >
            {t('New Poll or Election')}
          </Link>
        ) : null}
      </div>
      {workspace.votes.length === 0 ? (
        <EmptyState
          title={t('No Polls Yet')}
          description={t(
            workspace.canManage
              ? 'Create a public poll or private election for your society.'
              : 'Your society has not created a poll or election yet.',
          )}
          action={
            workspace.canManage ? (
              <Link
                className="text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
                href="/admin/polls/new"
              >
                {t('Create a Poll')}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid gap-space-2">
          {workspace.votes.map((vote) => (
            <li key={vote.id}>
              <ListItem
                href={`/admin/polls/${vote.id}`}
                title={
                  <span className="break-words">
                    {vote.title || t('Untitled Draft')}
                  </span>
                }
                secondary={t('{type} · closes {date} (IST)', {
                  type: t(
                    vote.votingType === 'public'
                      ? 'Public poll'
                      : 'Private election',
                  ),
                  date: formatPollDateTime(vote.closesAt, locale),
                })}
                status={`poll.${vote.status}`}
                trailing={
                  vote.eligible === null
                    ? undefined
                    : t('{submitted} of {eligible} voted', {
                        submitted: formatLocalizedNumber(
                          vote.submitted ?? 0,
                          locale ?? 'en',
                        ),
                        eligible: formatLocalizedNumber(
                          vote.eligible,
                          locale ?? 'en',
                        ),
                      })
                }
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PollAdminDetailView({
  detail,
  participation,
  results,
  actions,
}: {
  detail: PollAdminVote;
  participation: PollParticipation | null;
  results: PollResults | null;
  actions: PollAdminActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  const { vote } = detail;
  const committeeView = !detail.canManage;
  return (
    <section className="grid min-w-0 gap-space-4">
      <Link
        className="text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
        href="/admin/polls"
      >
        {t('Back to Polls')}
      </Link>
      <div className="grid gap-space-2">
        <div className="flex flex-wrap items-center gap-space-2">
          <h1 className="text-title font-semibold break-words">
            {vote.title || t('Untitled Draft')}
          </h1>
          <PollStatus status={vote.status} />
        </div>
        <p className="text-body text-ink-muted">
          {t('{type} · Opens {opens} · Closes {closes} (IST)', {
            type: t(
              vote.votingType === 'public' ? 'Public poll' : 'Private election',
            ),
            opens: formatPollDateTime(vote.opensAt, locale),
            closes: formatPollDateTime(vote.closesAt, locale),
          })}
        </p>
        {vote.instructions ? (
          <p className="break-words whitespace-pre-line text-body">
            {vote.instructions}
          </p>
        ) : null}
        {vote.cancellationReason ? (
          <p className="text-body text-ink-muted">
            {t('Cancellation reason: {reason}', {
              reason: vote.cancellationReason,
            })}
          </p>
        ) : null}
        {vote.completionReason ? (
          <p className="text-body text-ink-muted">
            {t('Completion reason: {reason}', {
              reason: vote.completionReason,
            })}
          </p>
        ) : null}
      </div>

      {committeeView ? (
        <Card title={t('Committee View')}>
          <p className="text-body text-ink-muted">
            {t(
              'You can review this poll and its permitted results. Only administrators can change it.',
            )}
          </p>
        </Card>
      ) : null}

      {vote.status === 'draft' ? (
        <Card title={t('Readiness')}>
          {detail.readiness.ready ? (
            <p className="text-body text-success">
              {t('This poll is ready to open.')}
            </p>
          ) : (
            <ul className="list-disc space-y-space-1 pl-space-5 text-body">
              {detail.readiness.issues.map((issue) => (
                <li key={issue}>
                  {t(READINESS_MESSAGES[issue] ?? 'Check the poll setup.')}
                </li>
              ))}
            </ul>
          )}
          {detail.electoratePreview ? (
            <div className="mt-space-3 grid gap-space-2">
              <p className="text-body-strong">
                {t('{count} eligible units', {
                  count: number(detail.electoratePreview.eligibleUnits),
                })}
              </p>
              {detail.electoratePreview.unitsWithoutVoter.length ? (
                <p className="text-caption text-ink-muted">
                  {t(
                    detail.electoratePreview.unitsWithoutVoter.length >= 200
                      ? 'Units without an eligible representative: {units} (list capped)'
                      : 'Units without an eligible representative: {units}',
                    {
                      units: detail.electoratePreview.unitsWithoutVoter
                        .map((unit) => unit.unitLabel)
                        .join(', '),
                    },
                  )}
                </p>
              ) : null}
            </div>
          ) : null}
        </Card>
      ) : null}

      {vote.status !== 'draft' && vote.status !== 'cancelled' ? (
        <Card title={t('Frozen Voting Details')}>
          <p className="text-body">
            {t('Tenant representatives: {status}', {
              status: t(vote.tenantVoting ? 'Allowed' : 'Not allowed'),
            })}
          </p>
          <p className="text-caption text-ink-muted">
            {t(
              'These voter and tenant-voting rules were fixed when the poll was scheduled or opened.',
            )}
          </p>
        </Card>
      ) : null}

      {participation ? (
        <Card title={t('Participation')}>
          <PollParticipationView
            participation={participation}
            committeeView={committeeView}
            status={vote.status}
          />
        </Card>
      ) : null}
      {results ? (
        <Card title={t('Results')}>
          <PollResultsView results={results} />
        </Card>
      ) : null}
      {vote.status === 'completed' ? (
        <Card title={t('Export Results')}>
          <p className="mb-space-3 text-body text-ink-muted">
            {t(
              'Completed poll reports do not include email addresses. Private election exports keep the voter roster separate from choices.',
            )}
          </p>
          <p className="mb-space-3 text-caption text-ink-muted">
            {t('PDF and CSV downloads are in English.')}
          </p>
          <div className="flex flex-wrap gap-space-3">
            <a
              className="text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
              href={`/api/polls/${vote.id}/export?format=pdf`}
            >
              {t('Download PDF')}
            </a>
            <a
              className="text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
              href={`/api/polls/${vote.id}/export?format=csv`}
            >
              {t('Download CSV')}
            </a>
          </div>
        </Card>
      ) : null}
      <PollLifecycle detail={detail} actions={actions} />
    </section>
  );
}

export function NewPollView({ action }: { action: ModuleFormAction }) {
  const { translate: t } = useUiTranslator();
  return (
    <section className="grid gap-space-4">
      <Link
        className="text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
        href="/admin/polls"
      >
        {t('Back to Polls')}
      </Link>
      <h1 className="text-title font-semibold">
        {t('Create a Poll or Election')}
      </h1>
      <CreatePollDraftForm action={action} votingType="public" />
      <CreatePollDraftForm action={action} votingType="private" />
    </section>
  );
}

function CreatePollDraftForm({
  action,
  votingType,
}: {
  action: ModuleFormAction;
  votingType: 'public' | 'private';
}) {
  const { translate: t } = useUiTranslator();
  const router = useRouter();
  const label = t(
    votingType === 'public' ? 'New public poll' : 'New private election',
  );
  const description = t(
    votingType === 'public'
      ? 'Ask residents to choose one or more options.'
      : 'Create offices and candidates for a private election.',
  );
  return (
    <Card title={label} description={description}>
      <ModuleActionForm
        action={action}
        submitLabel={label}
        idempotent
        input={() => ({ votingType })}
        onSaved={(result) => {
          const parsed = pollWriteResultSchema.safeParse(result);
          if (parsed.success)
            router.push(`/admin/polls/${parsed.data.voteId}/edit`);
        }}
      >
        <p className="text-body text-ink-muted">{description}</p>
      </ModuleActionForm>
    </Card>
  );
}
