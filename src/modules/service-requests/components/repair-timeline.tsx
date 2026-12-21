// Show a privacy-scoped household repair timeline and collect personal answers.
'use client';

import {
  answerRepairEstimateAction,
  confirmRepairVisitAction,
  createRepairVisitPassAction,
  inviteRepairParticipantAction,
  setRepairFamilyPermissionAction,
} from '@/app/(resident)/requests/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import type { RepairDetail } from '@/modules/service-requests/schemas/repair-validation';
import { useId, useState } from 'react';
import { ServiceRequestActionForm } from './action-form';

const fieldClass =
  'min-h-12 w-full min-w-0 rounded-md border border-rule-strong bg-surface px-space-3 text-body focus-visible:outline-2 focus-visible:outline-focus';

export type RepairInviteOption = {
  occupancyId: string;
  relationship: string;
  name: string;
};

function useRequestId() {
  return useState(() => crypto.randomUUID())[0];
}

export function RepairTimeline({
  repair,
  canParticipate,
  canInvite,
  canCreatePass,
  inviteOptions,
}: {
  repair: RepairDetail;
  canParticipate: boolean;
  canInvite: boolean;
  canCreatePass: boolean;
  inviteOptions: RepairInviteOption[];
}) {
  const { locale, translate: t } = useUiTranslator();
  const prefix = useId();
  const [decision, setDecision] = useState<'accepted' | 'refused'>('accepted');
  const estimateId = useRequestId();
  const [visitIds] = useState(() =>
    repair.visits.map(() => crypto.randomUUID()),
  );
  const [permissionIds] = useState(() =>
    repair.participants.map(() => crypto.randomUUID()),
  );
  const inviteId = useRequestId();
  const latest = repair.estimates[0] ?? null;
  const format = (value: string) =>
    formatLocalizedDateTime(new Date(value), locale ?? 'en', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    });

  return (
    <div className="grid min-w-0 gap-space-4">
      <Card className="min-w-0" title={t('Repair Timeline')}>
        <div className="grid gap-space-3">
          <div className="flex flex-wrap items-center gap-space-2">
            <span className="text-body-strong">{t(repair.responsibility)}</span>
            <span className="text-body-strong">{t(repair.state)}</span>
          </div>
          <p className="text-body text-ink-muted">
            {t(
              'Everyone sees only the repair history and future steps permitted to their household participation.',
            )}
          </p>
          <ol className="grid gap-space-3">
            {repair.events.map((event) => (
              <li className="border-l-2 border-rule pl-space-3" key={event.id}>
                <p className="text-body-strong">
                  {event.event_type.replaceAll('_', ' ')}
                </p>
                {event.note ? <p>{event.note}</p> : null}
                <p className="text-caption text-ink-muted">
                  {event.actor_name ?? t('Homeish')} ·{' '}
                  {format(event.created_at)}
                </p>
              </li>
            ))}
          </ol>
          {repair.warranty_end_date ? (
            <p className="text-body">
              {t('Warranty through {date}', {
                date: repair.warranty_end_date,
              })}
            </p>
          ) : null}
        </div>
      </Card>

      <Card className="min-w-0" title={t('Household Participants')}>
        <ul className="grid gap-space-2">
          {repair.participants.map((participant) => (
            <li
              className="flex flex-wrap items-center justify-between gap-space-2 border-b border-rule pb-space-2"
              key={participant.id}
            >
              <span>
                {participant.name ?? t('Household Member')} ·{' '}
                {t(participant.relationship)}
              </span>
              {participant.relationship === 'family' ? (
                <span className="text-caption text-ink-muted">
                  {participant.family_permission
                    ? t('Spending permission active')
                    : t('No spending permission')}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {canInvite && inviteOptions.length ? (
          <ServiceRequestActionForm
            action={inviteRepairParticipantAction}
            input={(formData) => ({
              repairId: repair.id,
              occupancyId: String(formData.get('occupancyId') ?? ''),
              expectedVersion: repair.version,
              clientRequestId: inviteId,
            })}
            submitLabel={t('Invite to Future Steps')}
          >
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor={`${prefix}-invite`}
            >
              {t('Active Household Member')}
              <select
                className={fieldClass}
                id={`${prefix}-invite`}
                name="occupancyId"
                required
              >
                <option value="">{t('Choose a Member')}</option>
                {inviteOptions.map((option) => (
                  <option key={option.occupancyId} value={option.occupancyId}>
                    {option.name} · {t(option.relationship)}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-caption text-ink-muted">
              {t(
                'A new invitation starts at the invite event. It does not grant older requests, messages, photos, prices or passes.',
              )}
            </p>
          </ServiceRequestActionForm>
        ) : null}
        {canInvite
          ? repair.participants
              .filter(({ relationship }) => relationship === 'family')
              .map((participant) => {
                const permissionId =
                  permissionIds[
                    repair.participants.findIndex(
                      ({ id }) => id === participant.id,
                    )
                  ];
                return (
                  <ServiceRequestActionForm
                    action={setRepairFamilyPermissionAction}
                    className="border-t border-rule pt-space-3"
                    input={() => ({
                      repairId: repair.id,
                      participantId: participant.id,
                      active: !participant.family_permission,
                      expectedVersion: repair.version,
                      clientRequestId: permissionId,
                    })}
                    key={participant.id}
                    submitLabel={t(
                      participant.family_permission
                        ? 'Revoke Spending Permission'
                        : 'Grant Spending Permission',
                    )}
                  >
                    {null}
                  </ServiceRequestActionForm>
                );
              })
          : null}
      </Card>

      {latest?.state === 'awaiting_answer' ? (
        <Card className="min-w-0" title={t('Personal Repair Estimate Answer')}>
          <dl className="grid grid-cols-[auto_1fr] gap-space-2 text-body">
            <dt className="font-semibold">{t('Responsibility')}</dt>
            <dd>{t(latest.payer)}</dd>
            <dt className="font-semibold">{t('Scope')}</dt>
            <dd>{latest.scope}</dd>
            <dt className="font-semibold">{t('Labour')}</dt>
            <dd>₹{latest.labour_paise / 100}</dd>
            <dt className="font-semibold">{t('Material ceiling')}</dt>
            <dd>₹{latest.material_ceiling_paise / 100}</dd>
            <dt className="font-semibold">{t('Total')}</dt>
            <dd>₹{latest.total_paise / 100}</dd>
          </dl>
          {canParticipate ? (
            <ServiceRequestActionForm
              action={answerRepairEstimateAction}
              input={(formData) => ({
                repairId: repair.id,
                estimateId: latest.id,
                decision,
                reason: String(formData.get('reason') ?? '').trim() || null,
                adultDeclaration: formData.get('adultDeclaration') === 'on',
                expectedVersion: repair.version,
                expectedRevision: latest.revision,
                clientRequestId: estimateId,
              })}
              submitLabel={t('Save My Personal Answer')}
            >
              <label
                className="grid gap-space-1 text-body-strong"
                htmlFor={`${prefix}-decision`}
              >
                {t('My Answer')}
                <select
                  className={fieldClass}
                  id={`${prefix}-decision`}
                  name="decision"
                  onChange={(event) =>
                    setDecision(
                      event.currentTarget.value as 'accepted' | 'refused',
                    )
                  }
                  value={decision}
                >
                  <option value="accepted">{t('Accept Personally')}</option>
                  <option value="refused">{t('Refuse')}</option>
                </select>
              </label>
              <label className="grid gap-space-1" htmlFor={`${prefix}-reason`}>
                {t('Reason (Required When Refusing)')}
                <textarea
                  className={fieldClass}
                  id={`${prefix}-reason`}
                  maxLength={1000}
                  name="reason"
                  required={decision === 'refused'}
                />
              </label>
              <label className="flex min-h-12 items-center gap-space-2">
                <input name="adultDeclaration" type="checkbox" />
                {t(
                  'I am an adult and, if family, I have current spending permission for this repair.',
                )}
              </label>
            </ServiceRequestActionForm>
          ) : null}
        </Card>
      ) : null}

      {repair.visits.length ? (
        <Card className="min-w-0" title={t('Repair Visits')}>
          <ul className="grid gap-space-3">
            {repair.visits.map((visit, index) => (
              <li
                className="grid gap-space-3 border-b border-rule pb-space-3"
                key={visit.id}
              >
                <div>
                  <p className="text-body-strong">
                    {t('Attempt {number}', { number: visit.attempt_number })}
                  </p>
                  <p>
                    {format(visit.proposed_from)} – {format(visit.proposed_to)}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {t(visit.state)}
                    {visit.pass_approval_id
                      ? ` · ${t('Linked visitor pass')}`
                      : ''}
                  </p>
                </div>
                {canParticipate && visit.state === 'proposed' ? (
                  <ServiceRequestActionForm
                    action={confirmRepairVisitAction}
                    input={() => ({
                      visitId: visit.id,
                      expectedVersion: repair.version,
                      clientRequestId: visitIds[index],
                    })}
                    submitLabel={t('Confirm This Window')}
                  >
                    {null}
                  </ServiceRequestActionForm>
                ) : null}
                {canCreatePass &&
                visit.state === 'confirmed' &&
                !visit.pass_approval_id ? (
                  <ServiceRequestActionForm
                    action={createRepairVisitPassAction}
                    idempotent
                    input={(formData) => ({
                      visitId: visit.id,
                      visitorName: String(formData.get('visitorName') ?? ''),
                      vehicleNo:
                        String(formData.get('vehicleNo') ?? '').trim() || null,
                      expectedVersion: repair.version,
                    })}
                    submitLabel={t('Create One-use Pass')}
                  >
                    <label
                      className="grid gap-space-1"
                      htmlFor={`${prefix}-visitor-${visit.id}`}
                    >
                      {t('Repair Visitor Name')}
                      <input
                        className={fieldClass}
                        id={`${prefix}-visitor-${visit.id}`}
                        maxLength={120}
                        name="visitorName"
                        required
                      />
                    </label>
                    <label
                      className="grid gap-space-1"
                      htmlFor={`${prefix}-vehicle-${visit.id}`}
                    >
                      {t('Vehicle Number (Optional)')}
                      <input
                        className={fieldClass}
                        id={`${prefix}-vehicle-${visit.id}`}
                        maxLength={20}
                        name="vehicleNo"
                      />
                    </label>
                  </ServiceRequestActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="min-w-0" title={t('Promised Work and Checks')}>
        {repair.stages.length ? (
          <ol className="grid gap-space-3">
            {repair.stages.map((stage) => (
              <li className="grid gap-space-1" key={stage.id}>
                <p className="text-body-strong">
                  {stage.ordinal}. {stage.title}
                </p>
                <p className="text-caption text-ink-muted">
                  {t(stage.state)}
                  {stage.checkpoint_required ? ` · ${t('Check required')}` : ''}
                  {stage.final_required ? ` · ${t('Final check')}` : ''}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-body text-ink-muted">
            {t('The administrator has not saved the work stages yet.')}
          </p>
        )}
      </Card>
    </div>
  );
}
