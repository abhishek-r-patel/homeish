// Show resident polls, own-unit ballots, results and representative choices.
'use client';
import { EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card, ListItem } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { pollRepresentativeSetInputSchema } from '@/modules/poll/schemas/poll-inputs';
import type {
  PollMemberList,
  PollMemberVote,
  PollRepresentatives,
  PollResults,
} from '@/modules/poll/schemas/validation';
import Link from 'next/link';
import { useId } from 'react';
import { ResidentPollBallots } from './resident-ballots';
import { PollResultsView, PollStatus, formatPollDateTime } from './shared';

export function ResidentPollListView({ polls }: { polls: PollMemberList }) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <section className="grid min-w-0 gap-space-4">
      <div className="grid gap-space-1">
        <h1 className="text-title font-semibold">{t('Polls')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'See society polls and elections for units you live in. Only the unit’s voting representative can submit a ballot.',
          )}
        </p>
        <Link
          className="inline-flex min-h-12 items-center text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
          href="/polls/representatives"
        >
          {t('Choose Your Unit’s Voting Representative')}
        </Link>
      </div>
      {polls.votes.length === 0 ? (
        <EmptyState
          title={t('No Polls Yet')}
          description={t(
            'Polls for your units will appear here when your society schedules or opens them.',
          )}
        />
      ) : (
        <ul className="grid gap-space-2">
          {polls.votes.map((vote) => {
            const representativeUnits = vote.units.filter(
              (unit) => unit.isRepresentative,
            ).length;
            return (
              <li key={vote.id}>
                <ListItem
                  href={`/polls/${vote.id}`}
                  title={<span className="break-words">{vote.title}</span>}
                  secondary={t('{type} · closes {date} (IST)', {
                    type: t(
                      vote.votingType === 'public'
                        ? 'Public poll'
                        : 'Private election',
                    ),
                    date: formatPollDateTime(vote.closesAt, locale),
                  })}
                  status={`poll.${vote.status}`}
                  trailing={t(
                    representativeUnits === 1
                      ? '{count} voting unit'
                      : '{count} voting units',
                    {
                      count: formatLocalizedNumber(
                        representativeUnits,
                        locale ?? 'en',
                      ),
                    },
                  )}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function ResidentPollDetailView({
  detail,
  results,
  now,
  publicAction,
  privateAction,
}: {
  detail: PollMemberVote;
  results: PollResults | null;
  now: string;
  publicAction: ModuleFormAction;
  privateAction: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const { vote } = detail;
  const representatives = detail.units.filter((unit) => unit.isRepresentative);
  const deadlinePassed =
    vote.status === 'active' &&
    vote.closesAt !== null &&
    Date.parse(now) >= Date.parse(vote.closesAt);
  return (
    <section className="grid min-w-0 gap-space-4">
      <Link
        className="text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
        href="/polls"
      >
        {t('Back to Polls')}
      </Link>
      <div className="grid gap-space-2">
        <div className="flex flex-wrap items-center gap-space-2">
          <h1 className="text-title font-semibold break-words">{vote.title}</h1>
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
        {vote.status === 'scheduled' ? (
          <p className="text-caption text-ink-muted">
            {t(
              'This poll is scheduled. Ballot options will appear when voting opens.',
            )}
          </p>
        ) : null}
        {vote.instructions ? (
          <p className="break-words whitespace-pre-line text-body">
            {vote.instructions}
          </p>
        ) : null}
        {vote.status === 'cancelled' && vote.cancellationReason ? (
          <p className="text-body text-ink-muted">
            {t('This poll was cancelled: {reason}', {
              reason: vote.cancellationReason,
            })}
          </p>
        ) : null}
        {vote.completionReason ? (
          <p className="text-body text-ink-muted">
            {t('Voting was completed early: {reason}', {
              reason: vote.completionReason,
            })}
          </p>
        ) : null}
      </div>
      {vote.status === 'active' &&
      !deadlinePassed &&
      representatives.length > 0 ? (
        <ResidentPollBallots
          detail={detail}
          publicAction={publicAction}
          privateAction={privateAction}
        />
      ) : vote.status === 'active' && !deadlinePassed ? (
        <Card title={t('Ballot Not Available')}>
          <p className="text-body text-ink-muted">
            {t(
              'You can see this poll, but only its unit representative can vote.',
            )}
          </p>
        </Card>
      ) : null}
      {deadlinePassed ? (
        <Card title={t('Voting Has Closed')}>
          <p className="text-body text-ink-muted">
            {t(
              'The poll is being updated. Refresh shortly to see its final status.',
            )}
          </p>
        </Card>
      ) : null}
      {results ? (
        <Card title={t('Poll Results')}>
          <PollResultsView results={results} />
        </Card>
      ) : null}
    </section>
  );
}

export function PollRepresentativesView({
  representatives,
  action,
}: {
  representatives: PollRepresentatives & { canSetRepresentative: boolean };
  action: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const relationship = (value: string) => {
    if (locale !== 'hi') return value;
    if (value === 'owner') return t('Owner');
    if (value === 'tenant') return t('Tenant');
    if (value === 'family') return t('Family member');
    throw new Error(`Unknown voting relationship: ${value}`);
  };
  const id = useId();
  return (
    <section className="grid gap-space-4">
      <Link
        className="text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
        href="/polls"
      >
        {t('Back to Polls')}
      </Link>
      <div className="grid gap-space-1">
        <h1 className="text-title font-semibold">
          {t('Voting Representatives')}
        </h1>
        <p className="text-body text-ink-muted">
          {t(
            'Each unit gets one vote. An active owner can choose the representative for their own unit. Administrators can manage all units.',
          )}
        </p>
      </div>
      {representatives.units.length === 0 ? (
        <EmptyState
          title={t('No Units to Show')}
          description={t('Eligible units and occupants will appear here.')}
        />
      ) : (
        <ul className="grid gap-space-3">
          {representatives.units.map((unit, index) => (
            <li key={unit.unitId}>
              <Card
                title={`${unit.blockName ? `${unit.blockName} · ` : ''}${unit.unitLabel}`}
              >
                <div className="grid gap-space-2">
                  <p className="text-body text-ink-muted">
                    {t('Current default or designated voter: {voter}', {
                      voter: unit.effective
                        ? `${unit.effective.name} (${relationship(unit.effective.relationship)})`
                        : t('No eligible representative'),
                    })}
                  </p>
                  {unit.designated ? (
                    <p className="text-caption text-ink-muted">
                      {t('Designated: {name} ({relationship})', {
                        name: unit.designated.name,
                        relationship: relationship(
                          unit.designated.relationship,
                        ),
                      })}
                    </p>
                  ) : null}
                  {representatives.canSetRepresentative ? (
                    <ModuleActionForm
                      action={action}
                      submitLabel={t('Save Representative')}
                      input={(form) =>
                        pollRepresentativeSetInputSchema.parse({
                          unitId: unit.unitId,
                          membershipId:
                            String(form.get(`membership-${index}`) ?? '') ||
                            null,
                          expectedVersion: unit.version,
                        })
                      }
                    >
                      <SelectInput
                        id={`${id}-membership-${index}`}
                        name={`membership-${index}`}
                        label={t('Choose the Voting Representative')}
                        defaultValue={unit.designated?.membershipId ?? ''}
                        options={[
                          { value: '', label: t('Use the Unit Default') },
                          ...unit.options.map((option) => ({
                            value: option.membershipId,
                            label: t(
                              option.isPrimary
                                ? '{name} ({relationship}, Primary Occupant)'
                                : '{name} ({relationship})',
                              {
                                name: option.name,
                                relationship: relationship(option.relationship),
                              },
                            ),
                          })),
                        ]}
                      />
                    </ModuleActionForm>
                  ) : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
