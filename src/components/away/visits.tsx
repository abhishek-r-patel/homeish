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
import { useUiTranslator } from '@/components/ui/language';
import {
  awayVisitInputSchema,
  awayVisitRevokeInputSchema,
  awayVisitPrivacyConfirmInputSchema,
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

export function AwayVisitControls({
  timeZone,
  schedules,
  visits,
  candidates,
  saveAction,
  revokeAction,
  confirmPrivacyAction,
  issueInvitationAction,
}: {
  timeZone: string;
  schedules: readonly AwaySchedule[];
  visits: readonly AwayVisit[];
  candidates: Candidates;
  saveAction: ModuleFormAction;
  revokeAction: ModuleFormAction;
  confirmPrivacyAction: ModuleFormAction;
  issueInvitationAction: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [kind, setKind] = useState<'helper' | 'neighbour' | 'outside'>(
    'helper',
  );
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
          </div>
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
