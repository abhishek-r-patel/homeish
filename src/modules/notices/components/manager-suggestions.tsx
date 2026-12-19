// Review private suggestions, draft a private answer and publish a separate anonymous outcome.
'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  closeNoticeSuggestionAction,
  publishNoticeSuggestionOutcomeAction,
  releaseNoticeSuggestionAnswerAction,
  reviewNoticeSuggestionAction,
  saveNoticeSuggestionAnswerAction,
} from '@/app/(admin)/admin/notices/actions';
import { useUiTranslator } from '@/components/ui/language';
import type { NoticeManagerSuggestion } from '../schemas/followup';
import { NoticeActionForm } from './action-form';

export function NoticeManagerSuggestions({
  canRelease,
  suggestions,
}: {
  canRelease: boolean;
  suggestions: NoticeManagerSuggestion[];
}) {
  const { translate: t } = useUiTranslator();
  return (
    <section className="grid gap-space-4" aria-labelledby="suggestion-queue">
      <header className="grid gap-space-2">
        <h2 className="text-heading font-semibold" id="suggestion-queue">
          {t('Private suggestions')}
        </h2>
        <p className="text-body text-ink-muted">
          {t(
            'Only managers see the sender, private draft and released private answer.',
          )}
        </p>
      </header>
      {suggestions.length === 0 ? (
        <p className="text-body text-ink-muted">
          {t('No private suggestions have been sent.')}
        </p>
      ) : (
        <ul className="grid gap-space-3">
          {suggestions.map((suggestion) => (
            <NoticeSuggestionReview
              canRelease={canRelease}
              key={suggestion.id}
              suggestion={suggestion}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function NoticeSuggestionReview({
  canRelease,
  suggestion,
}: {
  canRelease: boolean;
  suggestion: NoticeManagerSuggestion;
}) {
  const { translate: t } = useUiTranslator();
  const router = useRouter();
  const [answer, setAnswer] = useState(suggestion.draft_answer?.text ?? '');
  const [closeReason, setCloseReason] = useState('');
  const [outcomeTitle, setOutcomeTitle] = useState('');
  const [outcomeBody, setOutcomeBody] = useState('');
  const [outcomeConfirmed, setOutcomeConfirmed] = useState(false);
  const [outcomeRequestId] = useState(() => crypto.randomUUID());
  const refresh = () => router.refresh();
  const open =
    suggestion.status === 'new' || suggestion.status === 'under_review';
  const statusLabels = {
    new: 'New',
    under_review: 'Under review',
    answered: 'Answered',
    closed: 'Closed',
  } as const;
  return (
    <li className="grid gap-space-4 rounded-md border border-rule bg-surface p-space-4">
      <div className="grid gap-space-2">
        <p className="text-body-strong">
          {suggestion.author_name ?? t('Name unavailable')}
        </p>
        <p className="whitespace-pre-wrap break-words text-body">
          {suggestion.text}
        </p>
        <p className="text-caption text-ink-muted">
          {t(statusLabels[suggestion.status])}
        </p>
      </div>
      {suggestion.status === 'new' ? (
        <NoticeActionForm
          action={reviewNoticeSuggestionAction}
          className="grid"
          input={() => ({ suggestionId: suggestion.id })}
          onSuccess={refresh}
          refresh={false}
          submitLabel={t('Start review')}
        />
      ) : null}
      {suggestion.status === 'under_review' ? (
        <div className="grid gap-space-3">
          <NoticeActionForm
            action={saveNoticeSuggestionAnswerAction}
            className="grid gap-space-3"
            input={() => ({
              suggestionId: suggestion.id,
              text: answer,
              expectedUpdatedAt: suggestion.draft_answer?.updated_at ?? null,
            })}
            onSuccess={refresh}
            refresh={false}
            submitLabel={t('Save private answer draft')}
          >
            <label
              className="grid gap-space-1"
              htmlFor={`answer-${suggestion.id}`}
            >
              <span className="text-body-strong">
                {t('Private answer draft')}
              </span>
              <textarea
                className="min-h-32 rounded-md border border-rule-strong bg-surface p-space-3 text-body focus-visible:outline-2 focus-visible:outline-focus"
                id={`answer-${suggestion.id}`}
                maxLength={1000}
                onChange={(event) => setAnswer(event.currentTarget.value)}
                required
                value={answer}
              />
            </label>
          </NoticeActionForm>
          {canRelease && suggestion.draft_answer?.status === 'draft' ? (
            <NoticeActionForm
              action={releaseNoticeSuggestionAnswerAction}
              className="grid"
              confirmMessage={t(
                'Release this private answer to the original resident?',
              )}
              input={() => ({
                suggestionId: suggestion.id,
                expectedUpdatedAt: suggestion.draft_answer!.updated_at,
              })}
              onSuccess={refresh}
              refresh={false}
              submitLabel={t('Release private answer')}
            />
          ) : null}
        </div>
      ) : null}
      {suggestion.answer ? (
        <div className="rounded-md border border-rule bg-surface-sunken p-space-3">
          <p className="text-body-strong">{t('Released private answer')}</p>
          <p className="whitespace-pre-wrap break-words text-body">
            {suggestion.answer.text}
          </p>
        </div>
      ) : null}
      {canRelease && open ? (
        <NoticeActionForm
          action={closeNoticeSuggestionAction}
          className="grid gap-space-2"
          confirmMessage={t('Close without releasing a private answer?')}
          input={() => ({
            suggestionId: suggestion.id,
            reason: closeReason,
          })}
          onSuccess={refresh}
          refresh={false}
          submitLabel={t('Close without answer')}
          submitVariant="destructive"
        >
          <label
            className="grid gap-space-1"
            htmlFor={`close-${suggestion.id}`}
          >
            <span className="text-body-strong">{t('Internal reason')}</span>
            <input
              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body"
              id={`close-${suggestion.id}`}
              maxLength={500}
              onChange={(event) => setCloseReason(event.currentTarget.value)}
              required
              value={closeReason}
            />
          </label>
        </NoticeActionForm>
      ) : null}
      {canRelease &&
      suggestion.status === 'answered' &&
      !suggestion.public_outcome_notice_id ? (
        <NoticeActionForm
          action={publishNoticeSuggestionOutcomeAction}
          className="grid gap-space-3 border-t border-rule pt-space-4"
          confirmMessage={t(
            'Publish this new anonymous notice? It will not contain the sender or private answer.',
          )}
          input={() => ({
            suggestionId: suggestion.id,
            title: outcomeTitle,
            body: outcomeBody,
            explicitPrivacyConfirmation: outcomeConfirmed,
            clientRequestId: outcomeRequestId,
          })}
          onSuccess={refresh}
          refresh={false}
          submitLabel={t('Publish separate anonymous outcome')}
        >
          <p className="text-body-strong">{t('Separate public outcome')}</p>
          <p className="text-caption text-ink-muted">
            {t('Compose from blank fields. Audience: all residents.')}
          </p>
          <label
            className="grid gap-space-1"
            htmlFor={`outcome-title-${suggestion.id}`}
          >
            <span className="text-body-strong">{t('Public title')}</span>
            <input
              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body"
              id={`outcome-title-${suggestion.id}`}
              maxLength={120}
              onChange={(event) => setOutcomeTitle(event.currentTarget.value)}
              required
              value={outcomeTitle}
            />
          </label>
          <label
            className="grid gap-space-1"
            htmlFor={`outcome-body-${suggestion.id}`}
          >
            <span className="text-body-strong">{t('Public outcome')}</span>
            <textarea
              className="min-h-32 rounded-md border border-rule-strong bg-surface p-space-3 text-body"
              id={`outcome-body-${suggestion.id}`}
              maxLength={5000}
              onChange={(event) => setOutcomeBody(event.currentTarget.value)}
              required
              value={outcomeBody}
            />
          </label>
          <label className="flex min-h-12 items-start gap-space-2 text-body">
            <input
              checked={outcomeConfirmed}
              className="mt-space-1"
              onChange={(event) =>
                setOutcomeConfirmed(event.currentTarget.checked)
              }
              required
              type="checkbox"
            />
            <span>
              {t(
                'I checked that this copy has no sender, private answer or identifying detail.',
              )}
            </span>
          </label>
        </NoticeActionForm>
      ) : null}
      {suggestion.public_outcome_notice_id ? (
        <p className="text-caption text-ink-muted">
          {t('A separate anonymous outcome has already been published.')}
        </p>
      ) : null}
    </li>
  );
}
