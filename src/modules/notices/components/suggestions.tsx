// Submit and review private resident suggestions without exposing them on the board.
'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { submitNoticeSuggestionAction } from '@/app/(resident)/notices/actions';
import { useUiTranslator } from '@/components/ui/language';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import type { NoticeSuggestion } from '../schemas/followup';
import { NoticeActionForm } from './action-form';
import type { NoticeFormAction } from './action-form';

const REQUEST_KEY = 'homeish:notice:suggestion';

function requestId() {
  try {
    const current = sessionStorage.getItem(REQUEST_KEY);
    const value = current ?? crypto.randomUUID();
    sessionStorage.setItem(REQUEST_KEY, value);
    return value;
  } catch {
    return crypto.randomUUID();
  }
}

export function NoticeSuggestions({
  action = submitNoticeSuggestionAction,
  suggestions,
}: {
  action?: NoticeFormAction;
  suggestions: NoticeSuggestion[];
}) {
  const { locale, translate: t } = useUiTranslator();
  const router = useRouter();
  const [text, setText] = useState('');
  return (
    <section className="grid gap-space-4" aria-labelledby="my-suggestions">
      <header className="grid gap-space-2">
        <h2 className="text-heading font-semibold" id="my-suggestions">
          {t('My private suggestions')}
        </h2>
        <p className="text-body text-ink-muted">
          {t(
            'Only you, administrators and committee members can see this suggestion.',
          )}
        </p>
        <p className="text-caption text-ink-muted">
          {t(
            'Use Emergency or Service Requests for urgent help or a repair, not this private suggestion box.',
          )}
        </p>
      </header>
      <NoticeActionForm
        action={action}
        input={() => ({ text, clientRequestId: requestId() })}
        onSuccess={() => {
          try {
            sessionStorage.removeItem(REQUEST_KEY);
          } catch {
            // Private browsing can deny storage; the server request ID still prevents replay.
          }
          setText('');
          router.refresh();
        }}
        refresh={false}
        submitLabel={t('Send private suggestion')}
      >
        <label className="grid gap-space-1" htmlFor="notice-suggestion">
          <span className="text-body-strong">{t('Suggestion')}</span>
          <textarea
            className="min-h-32 rounded-md border border-rule-strong bg-surface p-space-3 text-body focus-visible:outline-2 focus-visible:outline-focus"
            id="notice-suggestion"
            maxLength={1000}
            minLength={1}
            onChange={(event) => setText(event.currentTarget.value)}
            required
            value={text}
          />
        </label>
        <p className="text-caption text-ink-muted">
          {t('{count} of 1000 characters', { count: text.length })}
        </p>
      </NoticeActionForm>
      {suggestions.length === 0 ? (
        <p className="text-body text-ink-muted">
          {t('Your sent suggestions will appear here.')}
        </p>
      ) : (
        <ul className="grid gap-space-3">
          {suggestions.map((suggestion) => (
            <li
              className="grid gap-space-2 rounded-md border border-rule bg-surface p-space-3"
              key={suggestion.id}
            >
              <div className="flex flex-wrap items-start justify-between gap-space-2">
                <span className="text-body-strong">
                  {t(
                    {
                      new: 'New',
                      under_review: 'Under review',
                      answered: 'Answered',
                      closed: 'Closed',
                    }[suggestion.status],
                  )}
                </span>
                <time className="text-caption text-ink-muted">
                  {formatLocalizedDateTime(
                    new Date(suggestion.created_at),
                    locale ?? 'en',
                    {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: 'Asia/Kolkata',
                    },
                  )}
                </time>
              </div>
              <p className="whitespace-pre-wrap break-words text-body">
                {suggestion.text}
              </p>
              {suggestion.answer ? (
                <div className="grid gap-space-2 border-t border-rule pt-space-3">
                  <p className="text-body-strong">{t('Private answer')}</p>
                  <p className="whitespace-pre-wrap break-words text-body">
                    {suggestion.answer.text}
                  </p>
                </div>
              ) : null}
              {suggestion.status === 'closed' && suggestion.closure_reason ? (
                <p className="text-caption text-ink-muted">
                  {suggestion.closure_reason}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
