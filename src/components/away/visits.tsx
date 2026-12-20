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
  awayVisitRespondInputSchema,
  awayVisitRevokeInputSchema,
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
  respondAction,
  issueInvitationAction,
}: {
  timeZone: string;
  schedules: readonly AwaySchedule[];
  visits: readonly AwayVisit[];
  candidates: Candidates;
  saveAction: ModuleFormAction;
  revokeAction: ModuleFormAction;
  respondAction: ModuleFormAction;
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
              {visit.status === 'pending' ? (
                <ModuleActionForm
                  action={respondAction}
                  submitLabel={t('Reply to Visit')}
                  input={(form) =>
                    awayVisitRespondInputSchema.parse({
                      visitId: visit.id,
                      accept: form.get('accept') === 'yes',
                      expectedVersion: visit.version,
                    })
                  }
                >
                  <SelectInput
                    id={`${id}-reply-${visit.id}`}
                    name="accept"
                    label={t('Visit reply')}
                    options={[
                      { value: 'yes', label: t('Accept this exact window') },
                      { value: 'no', label: t('Decline') },
                    ]}
                    required
                  />
                </ModuleActionForm>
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
