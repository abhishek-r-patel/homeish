// Render resident event lists, event details and the per-flat RSVP form with a contribution preview.
'use client';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { Card, ListItem } from '@/components/ui/record-display';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  type EventMemberDetail,
  type EventMemberFilter,
  type EventMemberList,
} from '@/modules/event/schemas/validation';
import { memberRsvpStatus } from '@/modules/event/server/summary';
import Link from 'next/link';
import { UnitRsvp } from './resident-rsvp';
import {
  EVENT_LINK_CLASS,
  EventStatusChip,
  describeContribution,
  formatEventDateTime,
} from './shared';

const FILTER_LABELS: Readonly<Record<EventMemberFilter, string>> = {
  upcoming: 'Upcoming',
  past: 'Past',
};

function listStatus(item: EventMemberList['items'][number]) {
  if (item.status === 'cancelled') return 'event.cancelled' as const;
  const status = memberRsvpStatus(item.myRsvps);
  if (status === 'going') return 'event_rsvp.going' as const;
  if (status === 'not_going') return 'event_rsvp.not_going' as const;
  return undefined;
}

export function ResidentEventListView({
  list,
  filter,
  basePath = '/events',
}: {
  list: EventMemberList;
  filter: EventMemberFilter;
  basePath?: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  function memberRsvpSummary(item: EventMemberList['items'][number]) {
    if (item.status === 'cancelled') return t('Cancelled');
    if (item.myRsvps.length === 0) return t('No RSVP yet');
    const reply = (rsvp: (typeof item.myRsvps)[number]) =>
      rsvp.status === 'going'
        ? t('Going · {people}', {
            people: t(
              rsvp.headcount === 1 ? '{count} person' : '{count} people',
              {
                count: formatLocalizedNumber(
                  rsvp.headcount ?? 0,
                  locale ?? 'en',
                ),
              },
            ),
          })
        : t(rsvp.status === 'not_going' ? 'Not going' : 'No RSVP yet');
    return item.myRsvps.length === 1
      ? reply(item.myRsvps[0]!)
      : item.myRsvps.map((rsvp) => `${rsvp.label}: ${reply(rsvp)}`).join('; ');
  }
  return (
    <section className="grid min-w-0 gap-space-5">
      <div className="grid gap-space-1">
        <h1 className="text-title font-semibold">{t('Events')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Society events open to your home. Tell the organisers who is coming. All times are India time (IST).',
          )}
        </p>
      </div>
      <nav aria-label={t('Event lists')} className="flex flex-wrap gap-space-4">
        {(Object.keys(FILTER_LABELS) as EventMemberFilter[]).map((value) => (
          <Link
            key={value}
            className={EVENT_LINK_CLASS}
            href={value === 'upcoming' ? basePath : `${basePath}?view=${value}`}
            aria-current={filter === value ? 'page' : undefined}
          >
            {t(FILTER_LABELS[value])}
          </Link>
        ))}
      </nav>
      {list.items.length === 0 ? (
        <EmptyState
          title={t(filter === 'past' ? 'No past events' : 'No upcoming events')}
          description={t(
            filter === 'past'
              ? 'Events that have ended or were cancelled will appear here.'
              : 'You will be notified when a new event is announced.',
          )}
        />
      ) : (
        <ul className="grid gap-space-2">
          {list.items.map((item) => (
            <li key={item.id}>
              <ListItem
                href={`/events/${item.id}`}
                title={<span className="break-words">{item.title}</span>}
                secondary={
                  <span className="break-words">
                    {formatEventDateTime(item.startsAt, locale)} IST
                    {item.venue ? ` · ${item.venue}` : ''} ·{' '}
                    {describeContribution(
                      item.contributionType,
                      item.contributionPaise,
                      locale,
                    )}{' '}
                    · {memberRsvpSummary(item)}
                  </span>
                }
                status={listStatus(item)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ResidentEventDetailView({
  detail,
  rsvpAction,
  backHref = '/events',
}: {
  detail: EventMemberDetail;
  rsvpAction: ModuleFormAction;
  backHref?: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  const { event } = detail;
  const hasContribution = event.contributionType !== 'none';
  return (
    <section className="grid min-w-0 gap-space-4">
      <Link className={EVENT_LINK_CLASS} href={backHref}>
        {t('Back to Events')}
      </Link>
      <div className="flex flex-wrap items-center gap-space-2">
        <h1 className="text-title font-semibold break-words">{event.title}</h1>
        <EventStatusChip status={event.status} past={event.past} />
      </div>
      {event.status === 'cancelled' ? (
        <Banner title={t('This event was cancelled')} tone="warning">
          {event.cancellationReason ?? t('No reason was given.')}
        </Banner>
      ) : null}
      <Card title={t('When and where')}>
        <dl className="grid gap-space-2 text-body">
          <div>
            <dt className="text-caption text-ink-muted">{t('Starts (IST)')}</dt>
            <dd>{formatEventDateTime(event.startsAt, locale)}</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">{t('Ends (IST)')}</dt>
            <dd>{formatEventDateTime(event.endsAt, locale)}</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">{t('Venue')}</dt>
            <dd className="break-words">{event.venue ?? t('Not set')}</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">
              {t('RSVPs close (IST)')}
            </dt>
            <dd>{formatEventDateTime(event.rsvpClosesAt, locale)}</dd>
          </div>
        </dl>
        {event.description ? (
          <p className="mt-space-3 break-words whitespace-pre-line text-body">
            {event.description}
          </p>
        ) : null}
      </Card>
      <Card title={t('Places and contribution')}>
        <dl className="grid gap-space-2 text-body">
          <div>
            <dt className="text-caption text-ink-muted">{t('Places left')}</dt>
            <dd>
              {detail.spotsLeft === null
                ? t('No limit')
                : detail.spotsLeft === 0
                  ? t('Full')
                  : t('{count} of {total}', {
                      count: number(detail.spotsLeft),
                      total: number(event.capacity ?? detail.spotsLeft),
                    })}
            </dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">{t('People going')}</dt>
            <dd>{number(detail.goingHeadcount)}</dd>
          </div>
          {event.maxPerUnit ? (
            <div>
              <dt className="text-caption text-ink-muted">
                {t('Limit per flat')}
              </dt>
              <dd>
                {t(
                  event.maxPerUnit === 1 ? '{count} person' : '{count} people',
                  { count: number(event.maxPerUnit) },
                )}
              </dd>
            </div>
          ) : null}
          <div>
            <dt className="text-caption text-ink-muted">{t('Contribution')}</dt>
            <dd>
              {describeContribution(
                event.contributionType,
                event.contributionPaise,
                locale,
              )}
            </dd>
          </div>
        </dl>
        {hasContribution ? (
          <p className="mt-space-3 text-caption text-ink-muted">
            {t(
              'The contribution is added to your flat’s bill as soon as you RSVP going.',
            )}
          </p>
        ) : null}
      </Card>
      {event.status === 'published' &&
      event.rsvpOpen &&
      detail.spotsLeft === 0 ? (
        <Banner title={t('This event is full')} tone="warning">
          {t(
            'New RSVPs or larger groups cannot be accepted. You can still say you are not going.',
          )}
        </Banner>
      ) : null}
      {hasContribution && !detail.billingEnabled && event.rsvpOpen ? (
        <Banner title={t('RSVPs are paused')} tone="warning">
          {t(
            'This event has a contribution, but billing is turned off for your society. Ask the committee to turn it on before you RSVP going.',
          )}
        </Banner>
      ) : null}
      <Card title={t('Your RSVP')}>
        {detail.myUnits.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('None of your flats are invited to this event.')}
          </p>
        ) : (
          <ul className="grid gap-space-5">
            {detail.myUnits.map((unit) => (
              <UnitRsvp
                key={unit.unitId}
                detail={detail}
                unit={unit}
                action={rsvpAction}
              />
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
