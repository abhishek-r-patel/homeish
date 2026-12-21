// Show bounded flat-history shares and immediate adult revocation.
'use client';
import { useId } from 'react';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import {
  gateShareInputSchema,
  gateShareRevokeSchema,
  type GateActivityShare,
} from '@/core/gate-activity/schemas';
import { useUiTranslator } from '@/components/ui/language';

export function GateSharingControls({
  unitId,
  candidates,
  shares,
  createAction,
  revokeAction,
}: {
  unitId: string;
  candidates: readonly {
    membershipId: string;
    name: string | null;
    relationship: string;
  }[];
  shares: readonly GateActivityShare[];
  createAction: ModuleFormAction;
  revokeAction: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <Card
      title={t('Share Earlier Flat Activity')}
      description={t(
        'One named declared adult receives a bounded read-only range. Any current declared adult can revoke it immediately.',
      )}
    >
      <ModuleActionForm
        action={createAction}
        idempotent
        submitLabel={t('Share Earlier Activity')}
        input={(form, clientRequestId) =>
          gateShareInputSchema.parse({
            unitId,
            recipientMembershipId: form.get('recipientMembershipId'),
            startsOn: String(form.get('startsOn') ?? ''),
            endsOn: String(form.get('endsOn') ?? ''),
            clientRequestId,
          })
        }
      >
        <SelectInput
          id={`${id}-recipient`}
          name="recipientMembershipId"
          label={t('Declared adult recipient')}
          options={candidates.map((candidate) => ({
            value: candidate.membershipId,
            label: candidate.name ?? t('Declared adult family member'),
          }))}
          required
        />
        <div className="grid gap-space-3 medium:grid-cols-2">
          <TextInput
            id={`${id}-from`}
            name="startsOn"
            type="date"
            label={t('First visible date')}
            required
          />
          <TextInput
            id={`${id}-to`}
            name="endsOn"
            type="date"
            label={t('Last visible date')}
            required
          />
        </div>
      </ModuleActionForm>
      {shares.length ? (
        <ul className="grid gap-space-3">
          {shares.map((share) => (
            <li key={share.id}>
              <p>
                {share.recipientName ?? t('Declared adult')} · {share.startsOn}–
                {share.endsOn} · {t(share.status)}
              </p>
              {share.status === 'active' ? (
                <ModuleActionForm
                  action={revokeAction}
                  submitLabel={t('Revoke Immediately')}
                  input={() =>
                    gateShareRevokeSchema.parse({
                      shareId: share.id,
                      expectedVersion: share.version,
                    })
                  }
                >
                  <p className="text-caption text-ink-muted">
                    {t('Revocation takes effect on the next read.')}
                  </p>
                </ModuleActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p>{t('No earlier gate activity is shared.')}</p>
      )}
    </Card>
  );
}
