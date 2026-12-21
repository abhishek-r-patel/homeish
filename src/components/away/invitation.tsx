// Exchange one private neighbour claim without disclosing hours before household confirmation.
'use client';

import { useId, useState } from 'react';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import type {
  AwaySchedule,
  awayNeighbourInvitationSchema,
} from '@/core/away/schemas';
import {
  awayNeighbourInvitationConfirmInputSchema,
  awayNeighbourInvitationInputSchema,
} from '@/core/away/schemas';
import { localTimeToIso } from '@/lib/local-time';
import type { z } from 'zod';

type AwayNeighbourInvitation = z.infer<typeof awayNeighbourInvitationSchema>;

export function AwayNeighbourInvitationControls({
  timeZone,
  schedules,
  invitations,
  issueAction,
  claimAction,
  confirmAction,
}: {
  timeZone: string;
  schedules: readonly AwaySchedule[];
  invitations: readonly AwayNeighbourInvitation[];
  issueAction: ModuleFormAction;
  claimAction: ModuleFormAction;
  confirmAction: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [secret, setSecret] = useState<string | null>(null);
  const periods = schedules.flatMap((schedule) =>
    schedule.periods
      .filter(
        (period) => period.status === 'scheduled' || period.status === 'active',
      )
      .map((period) => ({
        scheduleId: schedule.id,
        value: `${schedule.id}|${period.id}`,
        label: `${period.startsAt} → ${period.endsAt}`,
      })),
  );
  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Private Neighbour Invitation')}
        description={t(
          'Use this when Directory is off or the neighbour is not in a browseable list. The token reveals no dates.',
        )}
      >
        <ModuleActionForm
          action={issueAction}
          idempotent
          onSaved={(data) => {
            if (
              typeof data === 'object' &&
              data !== null &&
              'secret' in data &&
              typeof data.secret === 'string'
            ) {
              setSecret(data.secret);
            }
          }}
          submitLabel={t('Create Private Neighbour Invitation')}
          input={(form, clientRequestId) => {
            const [scheduleId, periodId] = String(
              form.get('period') ?? '',
            ).split('|');
            return awayNeighbourInvitationInputSchema.parse({
              scheduleId,
              periodId,
              startsAt: localTimeToIso(
                String(form.get('startsAt') ?? ''),
                timeZone,
              ),
              endsAt: localTimeToIso(
                String(form.get('endsAt') ?? ''),
                timeZone,
              ),
              tokenHash: '0'.repeat(64),
              clientRequestId,
            });
          }}
        >
          <div className="grid gap-space-3 medium:grid-cols-2">
            <SelectInput
              id={`${id}-period`}
              label={t('Exact Away occurrence')}
              name="period"
              options={periods.map(({ value, label }) => ({ value, label }))}
              required
            />
            <TextInput
              id={`${id}-start`}
              label={t('Selected visit start')}
              name="startsAt"
              required
              type="datetime-local"
            />
            <TextInput
              id={`${id}-end`}
              label={t('Selected visit end')}
              name="endsAt"
              required
              type="datetime-local"
            />
          </div>
        </ModuleActionForm>
        {secret ? (
          <Banner title={t('One-time neighbour secret')} tone="warning">
            <code className="break-all">{secret}</code>
          </Banner>
        ) : null}
      </Card>

      <Card
        title={t('Claim a Private Neighbour Invitation')}
        description={t(
          'Claiming proves only the signed-in eligible neighbour. The requesting household must confirm your identity and flat before visit hours appear.',
        )}
      >
        <ModuleActionForm
          action={claimAction}
          submitLabel={t('Claim Private Neighbour Invitation')}
          input={() => ({})}
        >
          <TextInput
            id={`${id}-secret`}
            label={t('One-time neighbour secret')}
            name="secret"
            required
          />
        </ModuleActionForm>
      </Card>

      {invitations.length ? (
        <Card title={t('Private Neighbour Confirmations')}>
          {invitations.map((invitation) => (
            <section
              className="grid gap-space-3 rounded-md border border-rule p-space-4"
              key={invitation.id}
            >
              <p className="font-semibold">
                {invitation.recipientName ?? t('Waiting to be claimed')} ·{' '}
                {invitation.recipientUnit ?? t('Unknown flat')}
              </p>
              <p className="text-caption text-ink-muted">
                {invitation.startsAt} → {invitation.endsAt} ·{' '}
                {t(invitation.status)}
              </p>
              {invitation.status === 'claimed' ? (
                <ModuleActionForm
                  action={confirmAction}
                  submitLabel={t('Confirm Neighbour and Flat')}
                  input={() =>
                    awayNeighbourInvitationConfirmInputSchema.parse({
                      invitationId: invitation.id,
                      expectedVersion: invitation.version,
                    })
                  }
                >
                  <p>
                    {t(
                      'Confirm this signed-in neighbour and another active flat. Only after this step will the selected hours be shown for acceptance.',
                    )}
                  </p>
                </ModuleActionForm>
              ) : null}
            </section>
          ))}
        </Card>
      ) : null}
    </section>
  );
}
