// Render meeting resolutions, outcomes and optional poll links.
'use client';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  meetingResolutionDeleteInputSchema,
  meetingResolutionOutcomeInputSchema,
  meetingResolutionPollCreateInputSchema,
  meetingResolutionPollLinkInputSchema,
  meetingResolutionSaveInputSchema,
} from '@/modules/meeting/schemas/input-validation';
import {
  MEETING_OUTCOMES,
  MEETING_RESOLUTION_BODY_MAX,
  MEETING_RESOLUTION_TITLE_MAX,
  type MeetingAdminDetail,
} from '@/modules/meeting/schemas/validation';
import Link from 'next/link';
import { useId } from 'react';
import type { MeetingAdminActions, MeetingAdminDetailModel } from './admin';
import { MEETING_LINK_CLASS, MEETING_OUTCOME_LABELS } from './shared';

function formText(form: FormData, key: string) {
  return String(form.get(key) ?? '');
}

function optionalCount(form: FormData, key: string) {
  const value = formText(form, key).trim();
  if (value === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : Number.NaN;
}
type Resolution = MeetingAdminDetail['resolutions'][number];

function ResolutionForm({
  detail,
  resolution,
  action,
}: {
  detail: MeetingAdminDetailModel;
  resolution: Resolution | null;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t(resolution ? 'Save Resolution' : 'Add Resolution')}
      input={(form) =>
        meetingResolutionSaveInputSchema.parse({
          meetingId: detail.meeting.id,
          resolutionId: resolution?.id ?? null,
          expectedVersion: resolution?.version ?? null,
          resolution: {
            title: formText(form, 'title'),
            body: formText(form, 'body') || null,
            agendaItemId: formText(form, 'agendaItemId') || null,
          },
        })
      }
    >
      <TextInput
        id={`${id}-title`}
        name="title"
        label={t('Resolution Title')}
        maxLength={MEETING_RESOLUTION_TITLE_MAX}
        defaultValue={resolution?.title ?? ''}
        required
      />
      <TextAreaInput
        id={`${id}-body`}
        name="body"
        label={t('Resolution Text (Optional)')}
        maxLength={MEETING_RESOLUTION_BODY_MAX}
        defaultValue={resolution?.body ?? ''}
        rows={3}
      />
      {detail.agenda.length ? (
        <SelectInput
          id={`${id}-agenda`}
          name="agendaItemId"
          label={t('Agenda Item (Optional)')}
          defaultValue={resolution?.agendaItemId ?? ''}
          options={[
            { value: '', label: t('Not Linked to an Agenda Item') },
            ...detail.agenda.map((item, index) => ({
              value: item.id,
              label: `${index + 1}. ${item.title}`,
            })),
          ]}
        />
      ) : null}
    </ModuleActionForm>
  );
}

function ResolutionPoll({
  detail,
  resolution,
  actions,
}: {
  detail: MeetingAdminDetailModel;
  resolution: Resolution;
  actions: MeetingAdminActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  if (!detail.pollEnabled) {
    return (
      <p className="text-caption text-ink-muted">
        {t('Turn on Polls & Voting to link a poll to this resolution.')}
      </p>
    );
  }
  if (resolution.poll) {
    return (
      <div className="grid gap-space-2">
        <p className="text-body break-words">
          {t('Linked poll:')}{' '}
          <Link
            className={MEETING_LINK_CLASS}
            href={`/admin/polls/${resolution.poll.id}`}
          >
            {resolution.poll.title || t('Untitled Poll')}
          </Link>{' '}
          (<span>{t(resolution.poll.status)}</span>)
        </p>
        {detail.canManage ? (
          <ModuleActionForm
            action={actions.linkPoll}
            submitLabel={t('Unlink Poll')}
            confirmMessage={t(
              'Unlink this poll? The poll itself is not changed.',
            )}
            input={() =>
              meetingResolutionPollLinkInputSchema.parse({
                resolutionId: resolution.id,
                expectedVersion: resolution.version,
                pollVoteId: null,
              })
            }
          >
            <span className="sr-only">
              {t('Unlink the poll from {title}', { title: resolution.title })}
            </span>
          </ModuleActionForm>
        ) : null}
      </div>
    );
  }
  if (!detail.canManage) {
    return (
      <p className="text-caption text-ink-muted">{t('No linked poll.')}</p>
    );
  }
  return (
    <div className="grid min-w-0 gap-space-3 medium:grid-cols-2">
      <ModuleActionForm
        action={actions.linkPoll}
        submitLabel={t('Link Poll')}
        input={(form) =>
          meetingResolutionPollLinkInputSchema.parse({
            resolutionId: resolution.id,
            expectedVersion: resolution.version,
            pollVoteId: formText(form, 'pollVoteId').trim(),
          })
        }
      >
        <TextInput
          id={`${id}-poll`}
          name="pollVoteId"
          label={t('Existing Poll ID')}
          helpText={t('Copy the ID from the poll’s address in Polls.')}
          required
        />
      </ModuleActionForm>
      <ModuleActionForm
        action={actions.createPoll}
        submitLabel={t('Create Poll Draft')}
        idempotent
        input={(_form, clientRequestId) =>
          meetingResolutionPollCreateInputSchema.parse({
            meetingId: detail.meeting.id,
            resolutionId: resolution.id,
            expectedVersion: resolution.version,
            clientRequestId,
          })
        }
      >
        <p className="text-caption text-ink-muted">
          {t(
            'Creates a public draft poll with For, Against and Abstain, then links it here. Open it from Polls when ready.',
          )}
        </p>
      </ModuleActionForm>
    </div>
  );
}

function ResolutionOutcome({
  resolution,
  action,
}: {
  resolution: Resolution;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Save Outcome')}
      input={(form) =>
        meetingResolutionOutcomeInputSchema.parse({
          resolutionId: resolution.id,
          expectedVersion: resolution.version,
          outcome: formText(form, 'outcome'),
          votesFor: optionalCount(form, 'votesFor'),
          votesAgainst: optionalCount(form, 'votesAgainst'),
          votesAbstain: optionalCount(form, 'votesAbstain'),
        })
      }
    >
      <SelectInput
        id={`${id}-outcome`}
        name="outcome"
        label={t('Outcome')}
        defaultValue={resolution.outcome}
        options={MEETING_OUTCOMES.map((value) => ({
          value,
          label: t(MEETING_OUTCOME_LABELS[value]),
        }))}
      />
      <div className="grid gap-space-3 medium:grid-cols-3">
        <TextInput
          id={`${id}-for`}
          name="votesFor"
          label={t('Votes for (Optional)')}
          inputMode="numeric"
          defaultValue={resolution.votesFor ?? ''}
        />
        <TextInput
          id={`${id}-against`}
          name="votesAgainst"
          label={t('Votes Against (Optional)')}
          inputMode="numeric"
          defaultValue={resolution.votesAgainst ?? ''}
        />
        <TextInput
          id={`${id}-abstain`}
          name="votesAbstain"
          label={t('Abstentions (Optional)')}
          inputMode="numeric"
          defaultValue={resolution.votesAbstain ?? ''}
        />
      </div>
    </ModuleActionForm>
  );
}

export function Resolutions({
  detail,
  actions,
}: {
  detail: MeetingAdminDetailModel;
  actions: MeetingAdminActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  const { meeting } = detail;
  const minutesPublished = detail.minutes?.status === 'published';
  const canEdit =
    detail.canManage && meeting.status !== 'cancelled' && !minutesPublished;
  if (meeting.status === 'cancelled' && detail.resolutions.length === 0)
    return null;
  return (
    <Card title={t('Resolutions')}>
      <div className="grid min-w-0 gap-space-4">
        {detail.resolutions.length === 0 ? (
          <p className="text-body text-ink-muted">{t('No resolutions yet.')}</p>
        ) : (
          <ol className="grid gap-space-4">
            {detail.resolutions.map((resolution, index) => (
              <li
                key={resolution.id}
                className="grid min-w-0 gap-space-3 rounded-md border border-rule p-space-3"
              >
                <div className="grid gap-space-1">
                  <h3 className="text-body-strong break-words">
                    {number(index + 1)}. {resolution.title}
                  </h3>
                  {resolution.body ? (
                    <p className="break-words whitespace-pre-line text-body">
                      {resolution.body}
                    </p>
                  ) : null}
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
                </div>
                <ResolutionPoll
                  detail={detail}
                  resolution={resolution}
                  actions={actions}
                />
                {detail.canManage &&
                meeting.status === 'held' &&
                !minutesPublished ? (
                  <ResolutionOutcome
                    resolution={resolution}
                    action={actions.setOutcome}
                  />
                ) : null}
                {canEdit ? (
                  <details className="grid gap-space-3">
                    <summary className="min-h-12 cursor-pointer py-space-2 text-body-strong text-brand">
                      {t('Edit Resolution {number}', {
                        number: number(index + 1),
                      })}
                    </summary>
                    <ResolutionForm
                      detail={detail}
                      resolution={resolution}
                      action={actions.saveResolution}
                    />
                    <ModuleActionForm
                      action={actions.deleteResolution}
                      submitLabel={t('Delete Resolution {number}', {
                        number: number(index + 1),
                      })}
                      confirmMessage={t(
                        'Delete this resolution? This cannot be undone.',
                      )}
                      input={() =>
                        meetingResolutionDeleteInputSchema.parse({
                          resolutionId: resolution.id,
                          expectedVersion: resolution.version,
                        })
                      }
                    >
                      <span className="sr-only">
                        {t('Delete {name}', { name: resolution.title })}
                      </span>
                    </ModuleActionForm>
                  </details>
                ) : null}
              </li>
            ))}
          </ol>
        )}
        {canEdit ? (
          <section
            aria-label={t('Add a Resolution')}
            className="grid gap-space-3"
          >
            <h3 className="text-body-strong">{t('Add a Resolution')}</h3>
            <ResolutionForm
              detail={detail}
              resolution={null}
              action={actions.saveResolution}
            />
          </section>
        ) : null}
      </div>
    </Card>
  );
}
