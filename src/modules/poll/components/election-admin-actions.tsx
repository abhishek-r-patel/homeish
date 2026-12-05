// Render P46 election stage, cancellation and returning-officer actions.
'use client';

import { useId } from 'react';
import {
  advancePollElectionAction,
  assignPollElectionOfficerAction,
  cancelPollElectionAction,
  revokePollElectionOfficerAction,
} from '@/app/(admin)/admin/polls/elections/actions';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import type { PollElectionDetail } from '@/modules/poll/server/election-read-model';

export function PollElectionStageForm({
  election,
}: {
  election: PollElectionDetail;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ModuleActionForm
      action={advancePollElectionAction}
      submitLabel={t('Advance stage')}
      confirmMessage={t('Advance the official election to its next stage?')}
      confirmVariant="primary"
      input={() => ({
        electionId: election.id,
        expectedRevision: election.revision,
      })}
    >
      <p>
        {t('Current stage')}: {t(election.stage.replaceAll('_', ' '))}
      </p>
      {null}
    </ModuleActionForm>
  );
}

export function PollElectionCancelForm({
  election,
}: {
  election: PollElectionDetail;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ModuleActionForm
      action={cancelPollElectionAction}
      submitLabel={t('Cancel election')}
      confirmMessage={t('Cancel this official election?')}
      confirmReason={{
        field: 'reason',
        label: t('Reason'),
        maxLength: 500,
      }}
      input={(data) => ({
        electionId: election.id,
        expectedRevision: election.revision,
        reason: data.get('reason'),
      })}
    >
      {null}
    </ModuleActionForm>
  );
}

export function PollElectionOfficerForm({
  election,
}: {
  election: PollElectionDetail;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  if (election.officer) {
    return (
      <ModuleActionForm
        action={revokePollElectionOfficerAction}
        submitLabel={t('Revoke returning officer')}
        confirmMessage={t('Revoke this returning officer’s access?')}
        confirmReason={{
          field: 'reason',
          label: t('Reason'),
          maxLength: 500,
        }}
        input={(data) => ({
          officerId: election.officer!.id,
          reason: data.get('reason'),
        })}
      >
        <p>{election.officer.name}</p>
        {null}
      </ModuleActionForm>
    );
  }
  return (
    <ModuleActionForm
      action={assignPollElectionOfficerAction}
      idempotent
      submitLabel={t('Assign returning officer')}
      input={(data) => ({
        electionId: election.id,
        profileId: data.get('profileId') || null,
        invitedEmail: data.get('invitedEmail') || null,
      })}
    >
      <SelectInput
        id={`${id}-member`}
        name="profileId"
        label={t('Society member (or leave blank for outside email)')}
        options={[
          { value: '', label: t('Outside person') },
          ...election.member_options.map((member) => ({
            value: member.user_id,
            label: member.name,
          })),
        ]}
      />
      <TextInput
        id={`${id}-email`}
        name="invitedEmail"
        type="email"
        label={t('Outside returning officer email')}
      />
    </ModuleActionForm>
  );
}
