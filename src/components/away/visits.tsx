// Select one exact helper, neighbour or outside visit without added household rights.
'use client';
import { useId, useState } from 'react';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import {
  awayVisitInputSchema,
  awayVisitRevokeInputSchema,
  awayVisitPrivacyConfirmInputSchema,
  awayVisitBatchInputSchema,
  type AwaySchedule,
  type AwayVisit,
} from '@/core/away/schemas';
import { localTimeToIso } from '@/lib/local-time';

type Candidates = {
  neighbours: readonly {
    membershipId: string;
    name: string | null;
    unitNumber: string;
  }[];
  helpers: readonly { staffId: string; name: string; staffCode: string }[];
  passes: readonly { id: string; visitorName: string }[];
};

function localDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}

export function AwayVisitControls({
  timeZone,
  schedules,
  visits,
  candidates,
  saveAction,
  saveBatchAction,
  revokeAction,
  confirmPrivacyAction,
  issueInvitationAction,
}: {
  timeZone: string;
  schedules: readonly AwaySchedule[];
  visits: readonly AwayVisit[];
  candidates: Candidates;
  saveAction: ModuleFormAction;
  saveBatchAction: ModuleFormAction;
  revokeAction: ModuleFormAction;
  confirmPrivacyAction: ModuleFormAction;
  issueInvitationAction: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [kind, setKind] = useState<'helper' | 'neighbour' | 'outside'>(
    'helper',
  );
  const [batchScheduleId, setBatchScheduleId] = useState(
    schedules[0]?.id ?? '',
  );
  const [batchKind, setBatchKind] = useState<'helper' | 'neighbour'>('helper');
  const [selectedPeriodIds, setSelectedPeriodIds] = useState<string[]>([]);
  const periodOptions = schedules.flatMap((schedule) =>
    schedule.periods
      .filter(
        (period) => period.status === 'scheduled' || period.status === 'active',
      )
      .map((period) => ({
        value: `${schedule.id}|${period.id}`,
        label: `${period.startsAt} → ${period.endsAt}`,
      })),
  );
  const batchPeriods =
    schedules
      .find(({ id }) => id === batchScheduleId)
      ?.periods.filter(
        (period) => period.status === 'scheduled' || period.status === 'active',
      ) ?? [];
  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Arrange One Away Visit')}
        description={t(
          'No visit is selected by default. Select one exact window and confirm every later change.',
        )}
      >
        <ModuleActionForm
          action={saveAction}
          idempotent
          submitLabel={t('Save Away Visit')}
          input={(form, clientRequestId) => {
            const [scheduleId, periodId] = String(
              form.get('period') ?? '',
            ).split('|');
            const target = String(form.get('target') ?? '');
            return awayVisitInputSchema.parse({
              scheduleId,
              periodId,
              visitKind: kind,
              targetMembershipId: kind === 'neighbour' ? target : null,
              targetStaffId: kind === 'helper' ? target : null,
              preapprovalId: kind === 'outside' ? target : null,
              startsAt: localTimeToIso(
                String(form.get('startsAt') ?? ''),
                timeZone,
              ),
              endsAt: localTimeToIso(
                String(form.get('endsAt') ?? ''),
                timeZone,
              ),
              clientRequestId,
              agreementConfirmed:
                kind === 'neighbour' || form.get('agreementConfirmed') === 'on',
            });
          }}
        >
          <div className="grid gap-space-3 medium:grid-cols-2">
            <SelectInput
              id={`${id}-period`}
              name="period"
              label={t('Exact Away occurrence')}
              options={periodOptions}
              required
            />
            <SelectInput
              id={`${id}-kind`}
              name="visitKind"
              label={t('Visit type')}
              defaultValue={kind}
              options={[
                { value: 'helper', label: t('Household helper') },
                { value: 'neighbour', label: t('Neighbour') },
                { value: 'outside', label: t('Outside caretaker pass') },
              ]}
              onChange={(event) =>
                setKind(event.currentTarget.value as typeof kind)
              }
              required
            />
            <SelectInput
              id={`${id}-target`}
              name="target"
              label={t('Named person or pass')}
              options={
                kind === 'helper'
                  ? candidates.helpers.map((helper) => ({
                      value: helper.staffId,
                      label: `${helper.name} · ${helper.staffCode}`,
                    }))
                  : kind === 'neighbour'
                    ? candidates.neighbours.map((neighbour) => ({
                        value: neighbour.membershipId,
                        label: `${neighbour.name ?? t('Adult neighbour')} · ${neighbour.unitNumber}`,
                      }))
                    : candidates.passes.map((pass) => ({
                        value: pass.id,
                        label: pass.visitorName,
                      }))
              }
              required
            />
            <TextInput
              id={`${id}-start`}
              name="startsAt"
              type="datetime-local"
              label={t('Visit start')}
              required
            />
            <TextInput
              id={`${id}-end`}
              name="endsAt"
              type="datetime-local"
              label={t('Visit end')}
              required
            />
            {kind !== 'neighbour' ? (
              <label className="flex min-h-12 items-center gap-space-2">
                <input name="agreementConfirmed" type="checkbox" required />
                {t('I confirmed the exact arrangement offline')}
              </label>
            ) : null}
          </div>
        </ModuleActionForm>
      </Card>
      <Card
        title={t('Select Exact Caretaker Dates')}
        description={t(
          'Select none or several displayed dates. One helper plus one other caretaker limit is checked across every Away plan.',
        )}
      >
        <ModuleActionForm
          action={saveBatchAction}
          idempotent
          submitLabel={t('Save Selected Caretaker Dates')}
          input={(form, clientRequestId) => {
            const target = String(form.get('batchTarget') ?? '');
            const earlyMinutes = form.get('earlyMinutes') === 'on' ? 5 : 0;
            return awayVisitBatchInputSchema.parse({
              scheduleId: batchScheduleId,
              visitKind: batchKind,
              targetMembershipId: batchKind === 'neighbour' ? target : null,
              targetStaffId: batchKind === 'helper' ? target : null,
              preapprovalId: null,
              windows: batchPeriods
                .filter(({ id }) => selectedPeriodIds.includes(id))
                .map((period) => {
                  const date = localDate(period.startsAt, timeZone);
                  let endsDate = date;
                  const startsTime = String(form.get('batchStartsAt') ?? '');
                  const endsTime = String(form.get('batchEndsAt') ?? '');
                  if (endsTime <= startsTime) {
                    const next = new Date(`${date}T00:00:00Z`);
                    next.setUTCDate(next.getUTCDate() + 1);
                    endsDate = next.toISOString().slice(0, 10);
                  }
                  return {
                    periodId: period.id,
                    startsAt: localTimeToIso(`${date}T${startsTime}`, timeZone),
                    endsAt: localTimeToIso(`${endsDate}T${endsTime}`, timeZone),
                    earlyMinutes,
                    agreementConfirmed:
                      batchKind === 'neighbour' ||
                      form.get('batchAgreementConfirmed') === 'on',
                  };
                }),
              batchClientRequestId: clientRequestId,
            });
          }}
        >
          <div className="grid gap-space-3 medium:grid-cols-2">
            <SelectInput
              id={`${id}-batch-schedule`}
              label={t('Away plan')}
              name="batchSchedule"
              onChange={(event) => {
                setBatchScheduleId(event.currentTarget.value);
                setSelectedPeriodIds([]);
              }}
              options={schedules.map((schedule) => ({
                value: schedule.id,
                label: `${t(schedule.repeatKind)} · ${schedule.periods.length}`,
              }))}
              value={batchScheduleId}
            />
            <SelectInput
              id={`${id}-batch-kind`}
              label={t('Caretaker type')}
              name="batchKind"
              onChange={(event) =>
                setBatchKind(event.currentTarget.value as typeof batchKind)
              }
              options={[
                { value: 'helper', label: t('Household helper') },
                { value: 'neighbour', label: t('Neighbour') },
              ]}
              value={batchKind}
            />
            <SelectInput
              id={`${id}-batch-target`}
              label={t('Named caretaker')}
              name="batchTarget"
              options={
                batchKind === 'helper'
                  ? candidates.helpers.map((helper) => ({
                      value: helper.staffId,
                      label: `${helper.name} · ${helper.staffCode}`,
                    }))
                  : candidates.neighbours.map((neighbour) => ({
                      value: neighbour.membershipId,
                      label: `${neighbour.name ?? t('Adult neighbour')} · ${neighbour.unitNumber}`,
                    }))
              }
              required
            />
            <TextInput
              id={`${id}-batch-start`}
              label={t('Caretaker start time')}
              name="batchStartsAt"
              required
              type="time"
            />
            <TextInput
              id={`${id}-batch-end`}
              label={t('Caretaker end time')}
              name="batchEndsAt"
              required
              type="time"
            />
          </div>
          <div className="flex flex-wrap gap-space-2">
            {batchPeriods.map((period) => (
              <label
                className="flex min-h-12 items-center gap-space-2 rounded-md border border-rule px-space-3"
                key={period.id}
              >
                <input
                  checked={selectedPeriodIds.includes(period.id)}
                  onChange={(event) =>
                    setSelectedPeriodIds((current) =>
                      event.currentTarget.checked
                        ? [...current, period.id]
                        : current.filter((id) => id !== period.id),
                    )
                  }
                  type="checkbox"
                />
                {period.startsAt.slice(0, 10)}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-space-2">
            <Button
              onClick={() =>
                setSelectedPeriodIds(batchPeriods.map(({ id }) => id))
              }
              type="button"
              variant="secondary"
            >
              {t('Select all displayed dates')}
            </Button>
            <Button
              onClick={() => setSelectedPeriodIds([])}
              type="button"
              variant="secondary"
            >
              {t('Clear selected dates')}
            </Button>
          </div>
          {batchKind === 'helper' ? (
            <label className="flex min-h-12 items-center gap-space-2">
              <input name="earlyMinutes" type="checkbox" />
              {t('Allow exactly five minutes early for these helper dates')}
            </label>
          ) : null}
          {batchKind !== 'neighbour' ? (
            <label className="flex min-h-12 items-center gap-space-2">
              <input name="batchAgreementConfirmed" type="checkbox" required />
              {t('I confirmed every selected arrangement offline')}
            </label>
          ) : null}
        </ModuleActionForm>
      </Card>
      <Card title={t('Away Visits')}>
        {visits.length ? (
          visits.map((visit) => (
            <section key={visit.id} className="grid gap-space-3">
              <p>
                {t(visit.visitKind)} · {t(visit.status)} · {visit.startsAt}
              </p>
              {visit.status === 'pending' &&
              visit.privacyConfirmationRequired ? (
                <ModuleActionForm
                  action={confirmPrivacyAction}
                  submitLabel={t('Confirm Private Neighbour')}
                  input={() =>
                    awayVisitPrivacyConfirmInputSchema.parse({
                      visitId: visit.id,
                      expectedVersion: visit.version,
                    })
                  }
                >
                  <p>
                    {t(
                      'Directory visibility changed. Confirm the exact signed-in neighbour and flat privately before the pending request is shown again.',
                    )}
                  </p>
                </ModuleActionForm>
              ) : visit.status === 'pending' ? (
                <p className="text-caption text-ink-muted">
                  {t('Waiting for the neighbour to accept this exact window.')}
                </p>
              ) : null}
              {visit.status === 'pending' || visit.status === 'accepted' ? (
                <>
                  <ModuleActionForm
                    action={revokeAction}
                    submitLabel={t('Revoke Visit')}
                    input={() =>
                      awayVisitRevokeInputSchema.parse({
                        visitId: visit.id,
                        expectedVersion: visit.version,
                      })
                    }
                  >
                    <p>{t('Revocation takes effect immediately.')}</p>
                  </ModuleActionForm>
                  {visit.visitKind === 'outside' ? (
                    <ModuleActionForm
                      action={issueInvitationAction}
                      submitLabel={t('Create Private Invitation')}
                      input={() => ({
                        visitId: visit.id,
                      })}
                    >
                      <p>
                        {t('The one-time secret is shown only after creation.')}
                      </p>
                    </ModuleActionForm>
                  ) : null}
                </>
              ) : null}
            </section>
          ))
        ) : (
          <p>{t('No Away visits are selected.')}</p>
        )}
      </Card>
    </section>
  );
}
