// Submit, review or reopen a Duty with reasoned, versioned actions.
'use client';
import { useState } from 'react';
import { changeDutyAction } from '@/app/duties/actions';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import { dutyChangeInputSchema, type DutyDetail } from '@/core/duties/schemas';
import { DutyProof } from './proof';
import Link from 'next/link';

function transitionForms(detail: DutyDetail, canManage: boolean) {
  const open = ['assigned', 'in_progress', 'blocked', 'rework'].includes(
    detail.state,
  );
  return [
    ...(open && detail.can_work ? ['start', 'block', 'resume', 'submit'] : []),
    ...(detail.can_review && detail.state === 'submitted'
      ? ['accept', 'return']
      : []),
    ...(canManage && ['closed', 'waived', 'cancelled'].includes(detail.state)
      ? ['reopen']
      : []),
    ...(canManage && !['closed', 'waived', 'cancelled'].includes(detail.state)
      ? ['waive', 'cancel']
      : []),
  ] as DutyAction[];
}

type DutyAction =
  | 'start'
  | 'block'
  | 'resume'
  | 'submit'
  | 'accept'
  | 'return'
  | 'reopen'
  | 'waive'
  | 'cancel';

const ACTION_LABELS: Record<DutyAction, string> = {
  start: 'Start Work',
  block: 'Report Blocker',
  resume: 'Resume',
  submit: 'Submit Work',
  accept: 'Accept',
  return: 'Return for Changes',
  reopen: 'Reopen',
  waive: 'Waive Duty',
  cancel: 'Cancel Error',
};

export function DutyReview({
  detail,
  canManage,
}: {
  detail: DutyDetail;
  canManage: boolean;
}) {
  const { translate: t } = useUiTranslator();
  const actions = transitionForms(detail, canManage);
  const [submissionRequestId] = useState(() => crypto.randomUUID());
  return (
    <Card title={detail.series.title}>
      <div className="grid gap-space-4">
        <div className="grid gap-space-1">
          <span className="text-caption text-ink-muted">
            {t('State')}: {t(detail.state)}
          </span>
          <span className="text-caption text-ink-muted">
            {t('Due')}: {detail.due_at}
          </span>
          <span className="text-caption text-ink-muted">
            {t('Attempt')}: {detail.attempt}
          </span>
        </div>
        <p className="whitespace-pre-wrap text-body">
          {detail.series.instructions}
        </p>
        {detail.inspection_recheck?.status === 'pending' ? (
          <div className="grid gap-space-2 rounded-md border border-warning bg-warning-tint p-space-3">
            <strong className="text-body-strong">
              {t('Awaiting Recheck')}
            </strong>
            <p className="text-caption text-ink-muted">
              {t('Completion is waiting for an inspection recheck.')}
              {detail.inspection_recheck.due_at
                ? ` ${t('Due')} ${detail.inspection_recheck.due_at}`
                : ''}
              {detail.inspection_recheck.late ? ` · ${t('Overdue')}` : ''}
            </p>
            {canManage && detail.inspection_recheck.linked_staff ? (
              <Link
                className="text-body-strong text-brand underline-offset-4 hover:underline"
                href="/admin/staff"
              >
                {t('Record a linked staff absence separately')}
              </Link>
            ) : null}
          </div>
        ) : null}
        <div className="grid gap-space-4 large:grid-cols-2">
          {actions.map((action) => (
            <ModuleActionForm
              action={changeDutyAction}
              key={action}
              submitLabel={t(ACTION_LABELS[action])}
              idempotent
              confirmMessage={
                ['waive', 'cancel', 'reopen'].includes(action)
                  ? t('This keeps the history and changes the current attempt.')
                  : undefined
              }
              input={(form, clientRequestId) =>
                dutyChangeInputSchema.parse({
                  occurrenceId: detail.id,
                  action,
                  note: String(form.get('note') || '') || null,
                  reviewOn: String(form.get('reviewOn') || '') || null,
                  worker: null,
                  expectedRevision: detail.revision,
                  independenceConfirmed:
                    form.get('independenceConfirmed') === 'true',
                  clientRequestId:
                    action === 'submit' ? submissionRequestId : clientRequestId,
                })
              }
            >
              {!['start', 'resume', 'accept'].includes(action) ? (
                <TextAreaInput
                  id={`${action}-note`}
                  label={
                    action === 'submit' ? t('Completion Note') : t('Reason')
                  }
                  name="note"
                  maxLength={500}
                  required
                />
              ) : null}
              {action === 'block' ? (
                <TextInput
                  id="block-review-date"
                  label={t('Next Review Date')}
                  name="reviewOn"
                  type="date"
                  required
                />
              ) : null}
              {['accept', 'return', 'waive'].includes(action) ? (
                <label className="inline-flex min-h-12 items-center gap-space-2">
                  <input
                    name="independenceConfirmed"
                    type="checkbox"
                    value="true"
                  />
                  {t('I did not perform this work')}
                </label>
              ) : null}
            </ModuleActionForm>
          ))}
        </div>
        <DutyProof detail={detail} submissionRequestId={submissionRequestId} />
        <div className="grid gap-space-3">
          <h2 className="text-body-strong">{t('History')}</h2>
          {detail.events.length === 0 ? (
            <p className="text-caption text-ink-muted">
              {t('No actions yet.')}
            </p>
          ) : (
            detail.events.map((event) => (
              <div
                className="border-b border-rule pb-space-2 text-caption"
                key={event.id}
              >
                <strong>{t(event.kind)}</strong>
                {event.reason || event.note ? (
                  <p>{event.reason ?? event.note}</p>
                ) : null}
                <span className="text-ink-muted">{event.created_at}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </Card>
  );
}
