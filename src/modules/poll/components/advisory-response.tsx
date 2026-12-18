// Draft, publish or withdraw a separate non-binding response after a public poll.
'use client';

import { useState } from 'react';
import {
  publishPollAdvisoryResponseAction,
  savePollAdvisoryResponseAction,
  withdrawPollAdvisoryResponseAction,
} from '@/app/(admin)/admin/polls/actions';
import { Card } from '@/components/ui/record-display';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import type { PollAdvisoryResponse } from '../schemas/validation';

export function PollAdvisoryResponseManager({
  canPublish,
  response,
  voteId,
  saveAction = savePollAdvisoryResponseAction,
  publishAction = publishPollAdvisoryResponseAction,
  withdrawAction = withdrawPollAdvisoryResponseAction,
}: {
  canPublish: boolean;
  response: PollAdvisoryResponse;
  voteId: string;
  saveAction?: ModuleFormAction;
  publishAction?: ModuleFormAction;
  withdrawAction?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const [text, setText] = useState(response?.text ?? '');
  return (
    <Card title={t('Non-binding advisory response')}>
      <p className="text-body text-ink-muted">
        {t(
          'This is separate from poll results. It is shown only to people still allowed to view those results.',
        )}
      </p>
      {response?.status === 'published' ? (
        <div className="grid gap-space-3">
          <p className="whitespace-pre-wrap break-words text-body">
            {response.text}
          </p>
          {canPublish ? (
            <ModuleActionForm
              action={withdrawAction}
              confirmMessage={t('Withdraw this published advisory response?')}
              input={() => ({
                voteId,
                expectedUpdatedAt: response.updated_at,
              })}
              submitLabel={t('Withdraw advisory response')}
            >
              <span />
            </ModuleActionForm>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-space-3">
          <ModuleActionForm
            action={saveAction}
            input={() => ({
              voteId,
              text,
              expectedUpdatedAt: response?.updated_at ?? null,
            })}
            submitLabel={t('Save advisory draft')}
          >
            <label
              className="grid gap-space-1"
              htmlFor={`poll-response-${voteId}`}
            >
              <span className="text-body-strong">{t('Advisory response')}</span>
              <textarea
                className="min-h-32 rounded-md border border-rule-strong bg-surface p-space-3 text-body"
                id={`poll-response-${voteId}`}
                maxLength={1000}
                onChange={(event) => setText(event.currentTarget.value)}
                required
                value={text}
              />
            </label>
          </ModuleActionForm>
          {canPublish && response?.status === 'draft' ? (
            <ModuleActionForm
              action={publishAction}
              confirmMessage={t('Publish this non-binding advisory response?')}
              input={() => ({
                voteId,
                expectedUpdatedAt: response.updated_at,
              })}
              submitLabel={t('Publish advisory response')}
            >
              <span />
            </ModuleActionForm>
          ) : null}
        </div>
      )}
    </Card>
  );
}
