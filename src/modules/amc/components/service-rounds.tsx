// Record and review one fixed service round without merging stop decisions.
'use client';

import { useState } from 'react';
import {
  recordAmcServiceVisitAction,
  reviewAmcServiceAttemptAction,
} from '@/app/(admin)/admin/amc/actions';
import { NoticeAttachmentUpload } from '@/modules/notices/components/attachment-upload';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import type { AmcServiceRounds } from '../schemas/service-plan';

export function AmcServiceRounds({
  rounds,
  canManage,
  recordAction = recordAmcServiceVisitAction,
  reviewAction = reviewAmcServiceAttemptAction,
  today,
}: {
  rounds: AmcServiceRounds;
  canManage: boolean;
  recordAction?: ModuleFormAction;
  reviewAction?: ModuleFormAction;
  today: string;
}) {
  const { translate: t } = useUiTranslator();
  if (rounds.length === 0) {
    return (
      <p className="text-body text-ink-muted">
        {t('Confirm a fixed plan to create service rounds.')}
      </p>
    );
  }
  return (
    <section className="grid gap-space-4">
      {rounds.map((round) => (
        <AmcRound
          canManage={canManage}
          key={round.id}
          recordAction={recordAction}
          reviewAction={reviewAction}
          round={round}
          today={today}
        />
      ))}
    </section>
  );
}

function AmcRound({
  round,
  canManage,
  recordAction,
  reviewAction,
  today,
}: {
  round: AmcServiceRounds[number];
  canManage: boolean;
  recordAction: ModuleFormAction;
  reviewAction: ModuleFormAction;
  today: string;
}) {
  const { translate: t } = useUiTranslator();
  const [selectedStops, setSelectedStops] = useState<string[]>([]);
  return (
    <article className="grid gap-space-4 rounded-md border border-rule bg-surface p-space-4">
      <header className="grid gap-space-1">
        <h3 className="text-body-strong">
          {t('Service round {number}', { number: round.round_number })}
        </h3>
        <p className="text-caption text-ink-muted">
          {t('Due {date}', { date: round.due_date })}
        </p>
      </header>
      <ul className="grid gap-space-2">
        {round.stops.map((stop) => {
          const latest = stop.attempts[0] ?? null;
          return (
            <li
              className="grid gap-space-2 rounded-md border border-rule p-space-3"
              key={stop.id}
            >
              <div className="flex flex-wrap items-start justify-between gap-space-2">
                <div className="grid gap-space-1">
                  <p className="text-body-strong">{stop.scope_label}</p>
                  <p className="text-caption text-ink-muted">
                    {latest
                      ? t('Attempt {number}: {state}', {
                          number: latest.attempt_number,
                          state: latest.decision ?? latest.work_state,
                        })
                      : t('No attempt recorded')}
                  </p>
                </div>
                {canManage ? (
                  <label className="flex min-h-12 items-center gap-space-2">
                    <input
                      checked={selectedStops.includes(stop.id)}
                      onChange={(event) =>
                        setSelectedStops((current) =>
                          event.currentTarget.checked
                            ? [...current, stop.id]
                            : current.filter((id) => id !== stop.id),
                        )
                      }
                      type="checkbox"
                    />
                    {t('Include in report')}
                  </label>
                ) : null}
              </div>
              {latest ? (
                <div className="grid gap-space-2 border-t border-rule pt-space-2">
                  <p className="whitespace-pre-wrap text-body">
                    {latest.summary}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {latest.visit_date} · {latest.technician}
                  </p>
                  {latest.detail ? (
                    <p className="text-caption text-ink-muted">
                      {latest.detail}
                    </p>
                  ) : null}
                  {latest.follow_up_on ? (
                    <p className="text-caption text-ink-muted">
                      {t('Follow up on {date}', {
                        date: latest.follow_up_on,
                      })}
                    </p>
                  ) : null}
                  {canManage &&
                  latest.decision !== 'accepted' &&
                  latest.work_state !== 'attempted' ? (
                    <div className="flex flex-wrap gap-space-3">
                      <ModuleActionForm
                        action={reviewAction}
                        input={() => ({
                          attemptId: latest.id,
                          decision: 'accepted',
                          reason: null,
                          responsibleMembershipId: null,
                          followUpOn: null,
                        })}
                        submitLabel={t('Accept stop')}
                      >
                        <span />
                      </ModuleActionForm>
                      {round.caller_membership_id ? (
                        <ModuleActionForm
                          action={reviewAction}
                          confirmMessage={t(
                            'Dispute this stop and assign follow-up?',
                          )}
                          input={(form) => ({
                            attemptId: latest.id,
                            decision: 'disputed',
                            reason: form.get('reason'),
                            responsibleMembershipId: round.caller_membership_id,
                            followUpOn: form.get('followUpOn'),
                          })}
                          submitLabel={t('Dispute stop')}
                        >
                          <label className="grid gap-space-1">
                            <span className="text-caption">{t('Reason')}</span>
                            <input
                              className="min-h-12 rounded-md border border-rule px-space-3"
                              maxLength={500}
                              name="reason"
                              required
                            />
                          </label>
                          <label className="grid gap-space-1">
                            <span className="text-caption">
                              {t('Follow-up date')}
                            </span>
                            <input
                              className="min-h-12 rounded-md border border-rule px-space-3"
                              min={today}
                              name="followUpOn"
                              required
                              type="date"
                            />
                          </label>
                        </ModuleActionForm>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {canManage ? (
        <ModuleActionForm
          action={recordAction}
          idempotent
          input={(form, clientRequestId) => ({
            roundId: round.id,
            visitDate: form.get('visitDate'),
            summary: form.get('summary'),
            technician: form.get('technician'),
            documentPath: form.get('attachmentPath') || null,
            stops: selectedStops.map((stopId) => ({
              stopId,
              workState: form.get(`state-${stopId}`),
              detail: String(form.get(`detail-${stopId}`) ?? '').trim() || null,
            })),
            clientRequestId,
          })}
          submitDisabled={selectedStops.length === 0}
          submitLabel={t('Record shared service report')}
        >
          <div className="grid gap-space-3 medium:grid-cols-2">
            <label className="grid gap-space-1">
              <span className="text-body-strong">
                {t('Service visit date')}
              </span>
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                defaultValue={today}
                max={today}
                name="visitDate"
                required
                type="date"
              />
            </label>
            <label className="grid gap-space-1">
              <span className="text-body-strong">{t('Technician')}</span>
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                maxLength={120}
                name="technician"
                required
              />
            </label>
          </div>
          <label className="grid gap-space-1">
            <span className="text-body-strong">{t('Visit summary')}</span>
            <textarea
              className="min-h-32 rounded-md border border-rule p-space-3"
              maxLength={2000}
              name="summary"
              required
            />
          </label>
          <NoticeAttachmentUpload
            bucket="amc-files"
            id={`amc-round-${round.id}-attachment`}
          />
          {round.stops
            .filter((stop) => selectedStops.includes(stop.id))
            .map((stop) => (
              <fieldset
                className="grid gap-space-2 border border-rule p-space-3"
                key={stop.id}
              >
                <legend className="px-space-1 text-body-strong">
                  {stop.scope_label}
                </legend>
                <label className="grid gap-space-1">
                  <span>{t('Work state')}</span>
                  <select
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    defaultValue="completed"
                    name={`state-${stop.id}`}
                  >
                    <option value="attempted">{t('Attempted')}</option>
                    <option value="partial">{t('Partial')}</option>
                    <option value="completed">{t('Completed')}</option>
                  </select>
                </label>
                <label className="grid gap-space-1">
                  <span>{t('Detail (Optional)')}</span>
                  <input
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    maxLength={500}
                    name={`detail-${stop.id}`}
                  />
                </label>
              </fieldset>
            ))}
        </ModuleActionForm>
      ) : null}
    </article>
  );
}
