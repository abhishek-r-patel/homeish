// Compose resident meeting, detail and personal action-item screens.
'use client';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { meetingActionStatusInputSchema } from '@/modules/meeting/schemas/input-validation';
import {
  MEETING_ACTION_NOTE_MAX,
  type MeetingMemberDetail,
  type MeetingMemberList,
  type MeetingMyAction,
} from '@/modules/meeting/schemas/validation';
import Link from 'next/link';
import { useId } from 'react';
import { SelfCheckIn } from './resident-check-in';
import { MeetingList, isUpcoming } from './resident-list';
import {
  MEETING_LINK_CLASS,
  MEETING_OUTCOME_LABELS,
  MEETING_TYPE_NAMES,
  MeetingActionChip,
  MeetingStatusChip,
  QuorumIndicator,
  formatMeetingDate,
  formatMeetingDateTime,
} from './shared';

function formText(form: FormData, key: string) {
  return String(form.get(key) ?? '');
}
export function MyMeetingActionsList({
  actions,
  action,
  meetingHrefBase,
  emptyDescription = 'Nothing is assigned to you right now.',
}: {
  actions: MeetingMyAction[];
  action: ModuleFormAction | null;
  meetingHrefBase: '/meetings' | '/admin/meetings';
  emptyDescription?: string;
}) {
  const { translate: t } = useUiTranslator();
  if (actions.length === 0) {
    return (
      <EmptyState
        title={t('No Action Items for You')}
        description={t(emptyDescription)}
      />
    );
  }
  return (
    <ul className="grid gap-space-3">
      {actions.map((item) => (
        <li key={item.id}>
          <MyActionCard
            item={item}
            action={action}
            meetingHrefBase={meetingHrefBase}
          />
        </li>
      ))}
    </ul>
  );
}

function MyActionCard({
  item,
  action,
  meetingHrefBase,
}: {
  item: MeetingMyAction;
  action: ModuleFormAction | null;
  meetingHrefBase: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const nextStatus = item.status === 'done' ? 'open' : 'done';
  return (
    <Card
      title={item.title}
      action={<MeetingActionChip status={item.status} overdue={item.overdue} />}
    >
      <div className="grid min-w-0 gap-space-3">
        <p className="text-body text-ink-muted break-words">
          {t('Due {date}', { date: formatMeetingDate(item.dueOn, locale) })} ·{' '}
          {t('From')}{' '}
          {item.meetingTitle === null ? (
            t('a society meeting')
          ) : (
            <Link
              className={MEETING_LINK_CLASS}
              href={`${meetingHrefBase}/${item.meetingId}`}
            >
              {item.meetingTitle}
            </Link>
          )}
        </p>
        {action ? (
          <ModuleActionForm
            action={action}
            submitLabel={t(nextStatus === 'done' ? 'Mark as Done' : 'Reopen')}
            input={(form) =>
              meetingActionStatusInputSchema.parse({
                actionId: item.id,
                expectedVersion: item.version,
                status: nextStatus,
                note: formText(form, 'note') || null,
              })
            }
          >
            <TextAreaInput
              id={`${id}-note`}
              name="note"
              label={t('Note (Optional)')}
              maxLength={MEETING_ACTION_NOTE_MAX}
              rows={2}
            />
          </ModuleActionForm>
        ) : null}
      </div>
    </Card>
  );
}

export function ResidentMeetingListView({
  workspace,
  now,
  statusAction,
}: {
  workspace: MeetingMemberList;
  now: string;
  statusAction: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const upcoming = workspace.meetings.filter((meeting) =>
    isUpcoming(meeting, now),
  );
  const past = workspace.meetings.filter(
    (meeting) => !isUpcoming(meeting, now),
  );
  return (
    <section className="grid min-w-0 gap-space-5">
      <div className="grid gap-space-1">
        <h1 className="text-title font-semibold">{t('Meetings')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Society general meetings for your home. All times are India time (IST).',
          )}
        </p>
      </div>
      <section aria-labelledby="meetings-upcoming" className="grid gap-space-3">
        <h2 id="meetings-upcoming" className="text-subheading">
          {t('Upcoming')}
        </h2>
        <MeetingList
          meetings={upcoming}
          emptyTitle={t('No Upcoming Meetings')}
          emptyDescription={t(
            'You will be notified when a meeting is scheduled.',
          )}
        />
      </section>
      <section aria-labelledby="meetings-past" className="grid gap-space-3">
        <h2 id="meetings-past" className="text-subheading">
          {t('Past and Cancelled')}
        </h2>
        <MeetingList
          meetings={past}
          emptyTitle={t('No Past Meetings')}
          emptyDescription={t('Held and cancelled meetings will appear here.')}
        />
      </section>
      <section aria-labelledby="meetings-actions" className="grid gap-space-3">
        <div className="flex flex-wrap items-baseline justify-between gap-space-2">
          <h2 id="meetings-actions" className="text-subheading">
            {t('My Action Items')}
          </h2>
          <Link
            className={`inline-flex min-h-12 items-center ${MEETING_LINK_CLASS}`}
            href="/meetings/actions"
          >
            {t('View All')}
          </Link>
        </div>
        <MyMeetingActionsList
          actions={workspace.actions.slice(0, 5)}
          action={statusAction}
          meetingHrefBase="/meetings"
        />
      </section>
    </section>
  );
}

export function ResidentMeetingDetailView({
  detail,
  checkInAction,
}: {
  detail: MeetingMemberDetail;
  checkInAction: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  const { meeting } = detail;
  return (
    <section className="grid min-w-0 gap-space-4">
      <Link className={MEETING_LINK_CLASS} href="/meetings">
        {t('Back to Meetings')}
      </Link>
      <div className="grid gap-space-2">
        <div className="flex flex-wrap items-center gap-space-2">
          <h1 className="text-title font-semibold break-words">
            {meeting.title}
          </h1>
          <MeetingStatusChip status={meeting.status} />
        </div>
        <p className="text-body text-ink-muted">
          {t(MEETING_TYPE_NAMES[meeting.meetingType])}
        </p>
      </div>
      {meeting.status === 'cancelled' ? (
        <Banner title={t('This Meeting Was Cancelled')} tone="warning">
          {meeting.cancellationReason ?? t('No reason was given.')}
        </Banner>
      ) : null}
      <Card title={t('When and Where')}>
        <dl className="grid gap-space-2 text-body">
          <div>
            <dt className="text-caption text-ink-muted">{t('Starts (IST)')}</dt>
            <dd>{formatMeetingDateTime(meeting.startsAt, locale)}</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">{t('Ends (IST)')}</dt>
            <dd>{formatMeetingDateTime(meeting.endsAt, locale)}</dd>
          </div>
          {meeting.venue ? (
            <div>
              <dt className="text-caption text-ink-muted">{t('Venue')}</dt>
              <dd className="break-words">{meeting.venue}</dd>
            </div>
          ) : null}
          {meeting.onlineUrl ? (
            <div>
              <dt className="text-caption text-ink-muted">
                {t('Online Link')}
              </dt>
              <dd className="break-all">
                <a
                  className={MEETING_LINK_CLASS}
                  href={meeting.onlineUrl}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {t('Join Online')}
                </a>
              </dd>
            </div>
          ) : null}
        </dl>
        {meeting.description ? (
          <p className="mt-space-3 break-words whitespace-pre-line text-body">
            {meeting.description}
          </p>
        ) : null}
      </Card>
      <SelfCheckIn detail={detail} action={checkInAction} />
      <Card title={t('Agenda')}>
        {detail.agenda.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('No agenda has been shared.')}
          </p>
        ) : (
          <ol className="grid list-decimal gap-space-2 pl-space-5 text-body">
            {detail.agenda.map((item) => (
              <li key={item.id} className="break-words">
                <span className="text-body-strong">{item.title}</span>
                {item.description ? (
                  <span className="block whitespace-pre-line text-ink-muted">
                    {item.description}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </Card>
      {meeting.status === 'held' ? (
        <>
          <Card title={t('Attendance Summary')}>
            <QuorumIndicator
              invited={detail.quorum.invited}
              present={detail.quorum.present}
              percent={detail.quorum.percent}
              meetingType={meeting.meetingType}
            />
          </Card>
          <Card title={t('Resolutions')}>
            {detail.resolutions.length === 0 ? (
              <p className="text-body text-ink-muted">
                {t('No resolutions were recorded.')}
              </p>
            ) : (
              <ul className="grid gap-space-3">
                {detail.resolutions.map((resolution) => (
                  <li key={resolution.id} className="grid gap-space-1">
                    <p className="text-body-strong break-words">
                      {resolution.title}
                    </p>
                    <p className="text-body">
                      {t('Outcome: {outcome}', {
                        outcome: t(MEETING_OUTCOME_LABELS[resolution.outcome]),
                      })}
                      {resolution.votesFor !== null ||
                      resolution.votesAgainst !== null ||
                      resolution.votesAbstain !== null
                        ? ` · ${t('For {for}, against {against}, abstain {abstain}', { for: number(resolution.votesFor ?? 0), against: number(resolution.votesAgainst ?? 0), abstain: number(resolution.votesAbstain ?? 0) })}`
                        : ''}
                    </p>
                    {resolution.poll ? (
                      <Link
                        className={MEETING_LINK_CLASS}
                        href={`/polls/${resolution.poll.id}`}
                      >
                        {t('View Linked Poll: {title}', {
                          title: resolution.poll.title,
                        })}
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : null}
      {detail.minutes ? (
        <Card
          title={t('Minutes')}
          description={t('Published {date} IST', {
            date: formatMeetingDateTime(detail.minutes.publishedAt, locale),
          })}
        >
          <p className="break-words whitespace-pre-line text-body">
            {detail.minutes.body}
          </p>
        </Card>
      ) : meeting.status === 'held' ? (
        <Card title={t('Minutes')}>
          <p className="text-body text-ink-muted">
            {t('Minutes have not been published yet.')}
          </p>
        </Card>
      ) : null}
    </section>
  );
}

export function MyMeetingActionsView({
  actions,
  statusAction,
  meetingHrefBase,
  backHref,
}: {
  actions: MeetingMyAction[];
  statusAction: ModuleFormAction;
  meetingHrefBase: '/meetings' | '/admin/meetings';
  backHref: string;
}) {
  const { translate: t } = useUiTranslator();
  const open = actions.filter((item) => item.status === 'open');
  const done = actions.filter((item) => item.status === 'done');
  return (
    <section className="grid min-w-0 gap-space-4">
      <Link className={MEETING_LINK_CLASS} href={backHref}>
        {t('Back to Meetings')}
      </Link>
      <div className="grid gap-space-1">
        <h1 className="text-title font-semibold">{t('My Action Items')}</h1>
        <p className="text-body text-ink-muted">
          {t('Tasks assigned to you at society meetings.')}
        </p>
      </div>
      <section aria-labelledby="actions-open" className="grid gap-space-3">
        <h2 id="actions-open" className="text-subheading">
          {t('Open')}
        </h2>
        <MyMeetingActionsList
          actions={open}
          action={statusAction}
          meetingHrefBase={meetingHrefBase}
        />
      </section>
      {done.length ? (
        <section aria-labelledby="actions-done" className="grid gap-space-3">
          <h2 id="actions-done" className="text-subheading">
            {t('Done')}
          </h2>
          <MyMeetingActionsList
            actions={done}
            action={statusAction}
            meetingHrefBase={meetingHrefBase}
          />
        </section>
      ) : null}
    </section>
  );
}
