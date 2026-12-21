// Show private adult and dated owner-residence controls.
'use client';
import { useId } from 'react';
import { Banner } from '@/components/ui/feedback';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import {
  adultDeclarationInputSchema,
  ownerResidenceDecisionInputSchema,
  ownerResidenceInputSchema,
  ownerResidenceReportInputSchema,
  type AdultDeclaration,
  type OwnerResidenceLink,
} from '@/core/schemas/household-eligibility';
import {
  gateDelegationInputSchema,
  type GateActivityDelegation,
} from '@/core/gate-activity/schemas';

export type OwnerResidenceProfileActions = {
  saveAdult: ModuleFormAction;
  submitResidence: ModuleFormAction;
  reportResidence: ModuleFormAction;
  saveDelegation: ModuleFormAction;
};

export function OwnerResidenceProfileControls({
  declaration,
  links,
  actions,
}: {
  declaration: AdultDeclaration;
  links: readonly OwnerResidenceLink[];
  actions: OwnerResidenceProfileActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Private Adult Declaration')}
        description={t(
          'This private declaration confirms only that this active membership is 18 or older. It is not Directory consent, visit permission or access sharing.',
        )}
      >
        <ModuleActionForm
          action={actions.saveAdult}
          idempotent
          submitLabel={t('Save Adult Declaration')}
          input={(form, clientRequestId) =>
            adultDeclarationInputSchema.parse({
              active: form.get('declared') === 'on',
              expectedVersion: declaration.version,
              clientRequestId,
            })
          }
        >
          <label className="flex min-h-12 items-center gap-space-2 text-body">
            <input
              type="checkbox"
              name="declared"
              defaultChecked={declaration.declared}
            />
            {t('I am 18 or older for this current society membership.')}
          </label>
          <Banner tone="info">
            {t(
              'Withdrawal stops adult-only listing and access immediately. A later declaration never restores earlier grants.',
            )}
          </Banner>
        </ModuleActionForm>
      </Card>
      <Card
        title={t('My Owner Residence Links')}
        description={t(
          'Ownership identifies the flat relationship only. A society admin must verify resident or off-site status before resident-only access changes.',
        )}
      >
        {links.length ? (
          links.map((link) => (
            <section
              key={link.occupantLinkId}
              className="grid gap-space-3 rounded-md border border-rule p-space-4"
            >
              <p className="font-semibold">
                {link.unitNumber} · {link.state ?? t('Unconfirmed')}
              </p>
              <ModuleActionForm
                action={actions.submitResidence}
                submitLabel={t('Submit for Admin Verification')}
                idempotent
                input={(form, clientRequestId) =>
                  ownerResidenceInputSchema.parse({
                    occupantLinkId: link.occupantLinkId,
                    proposedState: form.get('proposedState'),
                    effectiveOn: String(form.get('effectiveOn') ?? ''),
                    evidenceReference:
                      String(form.get('evidenceReference') ?? '') || null,
                    clientRequestId,
                  })
                }
              >
                <div className="grid gap-space-3 medium:grid-cols-2">
                  <SelectInput
                    id={`${id}-state-${link.occupantLinkId}`}
                    name="proposedState"
                    label={t('Reported status')}
                    options={[
                      { value: 'resident', label: t('Resident') },
                      { value: 'off_site', label: t('Off-site') },
                    ]}
                    required
                  />
                  <TextInput
                    id={`${id}-date-${link.occupantLinkId}`}
                    name="effectiveOn"
                    type="date"
                    label={t('Effective date')}
                    required
                  />
                </div>
                <TextInput
                  id={`${id}-evidence-${link.occupantLinkId}`}
                  name="evidenceReference"
                  label={t('Dated evidence reference (if earlier)')}
                />
              </ModuleActionForm>
              <ModuleActionForm
                action={actions.reportResidence}
                submitLabel={t('Report Residence Error')}
                input={(form) =>
                  ownerResidenceReportInputSchema.parse({
                    occupantLinkId: link.occupantLinkId,
                    reason: String(form.get('reason') ?? ''),
                    expectedVersion: link.version,
                  })
                }
              >
                <TextAreaInput
                  id={`${id}-report-${link.occupantLinkId}`}
                  name="reason"
                  label={t('Reason for immediate pause')}
                  required
                />
              </ModuleActionForm>
            </section>
          ))
        ) : (
          <p className="text-body text-ink-muted">
            {t('No active owner links for this membership.')}
          </p>
        )}
      </Card>
    </section>
  );
}

export function UnitOwnerResidenceControls({
  links,
  action,
}: {
  links: readonly OwnerResidenceLink[];
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <Card
      title={t('Owner Residence Review')}
      description={t(
        'Confirm a dated owner decision without treating ownership as title, vacancy or tenancy proof.',
      )}
    >
      {links.length ? (
        links.map((link) => (
          <ModuleActionForm
            key={link.occupantLinkId}
            action={action}
            submitLabel={t('Save Residence Decision')}
            input={(form) =>
              ownerResidenceDecisionInputSchema.parse({
                occupantLinkId: link.occupantLinkId,
                state: form.get('state'),
                effectiveOn: String(form.get('effectiveOn') ?? ''),
                evidenceReference:
                  String(form.get('evidenceReference') ?? '') || null,
                expectedVersion: link.version,
              })
            }
          >
            <p className="font-semibold">
              {link.ownerName ?? t('Owner')} · {link.state ?? t('Unconfirmed')}
              {link.proposedState ? ` · ${link.proposedState}` : ''}
            </p>
            <div className="grid gap-space-3 medium:grid-cols-2">
              <SelectInput
                id={`${id}-decision-${link.occupantLinkId}`}
                name="state"
                label={t('Verified residence status')}
                options={[
                  { value: 'resident', label: t('Resident') },
                  { value: 'off_site', label: t('Off-site') },
                ]}
                required
              />
              <TextInput
                id={`${id}-effective-${link.occupantLinkId}`}
                name="effectiveOn"
                type="date"
                label={t('Effective date')}
                required
              />
            </div>
            <TextInput
              id={`${id}-reference-${link.occupantLinkId}`}
              name="evidenceReference"
              label={t('Dated evidence reference (if earlier)')}
            />
          </ModuleActionForm>
        ))
      ) : (
        <p>{t('No active owner links need review.')}</p>
      )}
    </Card>
  );
}

export function GateDelegationControls({
  unitId,
  unitNumber,
  candidates,
  delegations,
  action,
}: {
  unitId: string;
  unitNumber: string;
  candidates: readonly {
    membershipId: string;
    name: string | null;
  }[];
  delegations: readonly GateActivityDelegation[];
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const unitDelegations = delegations.filter(
    (delegation) => delegation.unitId === unitId,
  );
  return (
    <Card
      title={t('Delegated Gate History for {unit}', { unit: unitNumber })}
      description={t(
        'A current primary tenant may delegate bounded history sharing to a verified off-site owner. Revocation ends every share created from that authority.',
      )}
    >
      {candidates.length ? (
        <ModuleActionForm
          action={action}
          idempotent
          submitLabel={t('Delegate Gate History')}
          input={(form, clientRequestId) =>
            gateDelegationInputSchema.parse({
              unitId,
              ownerMembershipId: form.get('ownerMembershipId'),
              active: true,
              expectedVersion: 0,
              clientRequestId,
            })
          }
        >
          <SelectInput
            id={`${id}-owner-${unitId}`}
            name="ownerMembershipId"
            label={t('Verified off-site owner')}
            options={candidates.map((candidate) => ({
              value: candidate.membershipId,
              label: candidate.name ?? t('Owner'),
            }))}
            required
          />
        </ModuleActionForm>
      ) : (
        <p>{t('No verified off-site owner needs delegation.')}</p>
      )}
      {unitDelegations.map((delegation) =>
        delegation.status === 'active' ? (
          <ModuleActionForm
            key={delegation.id}
            action={action}
            submitLabel={t('Revoke Gate History Delegation')}
            input={(form, clientRequestId) =>
              gateDelegationInputSchema.parse({
                unitId,
                ownerMembershipId: delegation.ownerMembershipId,
                active: false,
                expectedVersion: delegation.version,
                clientRequestId,
              })
            }
          >
            <p className="text-caption text-ink-muted">
              {t('Delegated to {name}', {
                name: delegation.ownerName ?? t('Owner'),
              })}
            </p>
          </ModuleActionForm>
        ) : null,
      )}
    </Card>
  );
}
