// Let audience residents volunteer, pledge privately and submit payment or in-kind references.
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
  EVENT_SUPPORT_KINDS,
  campaignContributionInputSchema,
  campaignPledgeInputSchema,
  campaignRecognitionWithdrawInputSchema,
  campaignVolunteerInputSchema,
  type EventCampaignSummary,
} from '@/modules/event/schemas/campaigns';

export type CampaignResidentActions = {
  volunteer: ModuleFormAction;
  pledge: ModuleFormAction;
  contribution: ModuleFormAction;
  withdrawRecognition: ModuleFormAction;
};

export function EventCampaignContribute({
  summaries,
  actions,
}: {
  summaries: readonly EventCampaignSummary[];
  actions: CampaignResidentActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  if (!summaries.length) {
    return (
      <Card title={t('Campaigns and Voluntary Support')}>
        <Banner tone="neutral" title={t('No campaigns open for your home')}>
          {t('You will see only published causes in your event audience.')}
        </Banner>
      </Card>
    );
  }
  return (
    <section className="grid gap-space-5">
      {summaries.map((summary) => {
        const myVolunteer = summary.volunteers.find(({ is_mine }) => is_mine);
        const myPledge = summary.pledges.find(({ is_mine }) => is_mine);
        const myConfirmedSupport = summary.contributions.filter(
          (contribution) =>
            contribution.is_mine && contribution.status === 'confirmed',
        );
        return (
          <Card key={summary.campaign.id} title={summary.campaign.title}>
            <p className="text-body">{summary.campaign.purpose}</p>
            <Banner tone="info" title={t('Restricted purpose')}>
              {summary.campaign.restricted_terms}
            </Banner>
            {summary.recognitions.length ? (
              <p className="text-caption text-ink-muted">
                {t('Opted-in supporters')}: {summary.recognitions.join(', ')}
              </p>
            ) : null}
            <div className="grid gap-space-3 medium:grid-cols-3">
              <div>
                <p className="text-caption text-ink-muted">
                  {t('Verified campaign total')}
                </p>
                <p className="text-body-strong">
                  {t('{count} paise', {
                    count: String(summary.snapshot.collected_paise),
                  })}
                </p>
              </div>
              <div>
                <p className="text-caption text-ink-muted">{t('Target')}</p>
                <p className="text-body-strong">
                  {summary.snapshot.target_paise === null
                    ? t('No target')
                    : t('{count} paise', {
                        count: String(summary.snapshot.target_paise),
                      })}
                </p>
              </div>
              <div>
                <p className="text-caption text-ink-muted">
                  {t('In-kind verified')}
                </p>
                <p className="text-body-strong">
                  {summary.snapshot.in_kind_count}
                </p>
              </div>
            </div>
            <details>
              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                {t('Volunteer')}
              </summary>
              <ModuleActionForm
                action={actions.volunteer}
                idempotent
                submitLabel={t(
                  myVolunteer?.status === 'opted_in' ||
                    myVolunteer?.status === 'assigned'
                    ? 'Withdraw Volunteer Choice'
                    : 'Volunteer for Campaign',
                )}
                input={(_, clientRequestId) =>
                  campaignVolunteerInputSchema.parse({
                    campaignId: summary.campaign.id,
                    optIn:
                      myVolunteer?.status !== 'opted_in' &&
                      myVolunteer?.status !== 'assigned',
                    clientRequestId,
                  })
                }
              >
                <p className="text-body">
                  {t(
                    'Volunteer consent grants no Visitor, gate or account authority.',
                  )}
                </p>
              </ModuleActionForm>
            </details>
            <details>
              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                {t('Pledge privately')}
              </summary>
              <ModuleActionForm
                action={actions.pledge}
                idempotent
                submitLabel={t('Save Pledge')}
                input={(form, clientRequestId) =>
                  campaignPledgeInputSchema.parse({
                    campaignId: summary.campaign.id,
                    amountPaise: Number(form.get('amountPaise') ?? 0),
                    recognitionEnabled: form.get('recognitionEnabled') === 'on',
                    active: true,
                    expectedVersion: myPledge?.version ?? null,
                    clientRequestId,
                  })
                }
              >
                <TextInput
                  id={`${id}-pledge-${summary.campaign.id}`}
                  name="amountPaise"
                  type="number"
                  min={1}
                  step={1}
                  label={t('Pledge in paise')}
                  defaultValue={myPledge?.amount_paise ?? ''}
                  required
                />
                <label className="flex min-h-12 items-center gap-space-2 text-body">
                  <input
                    type="checkbox"
                    name="recognitionEnabled"
                    defaultChecked={myPledge?.recognition_enabled ?? false}
                  />
                  {t('Allow my name in the published supporter list')}
                </label>
                <p className="text-caption text-ink-muted">
                  {t(
                    'A pledge is unpaid intent, not debt, arrears or a financial entry.',
                  )}
                </p>
              </ModuleActionForm>
              {myPledge?.status === 'active' ? (
                <ModuleActionForm
                  action={actions.pledge}
                  submitLabel={t('Withdraw Pledge')}
                  input={(_, clientRequestId) =>
                    campaignPledgeInputSchema.parse({
                      campaignId: summary.campaign.id,
                      amountPaise: Number(myPledge.amount_paise ?? 0),
                      recognitionEnabled: false,
                      active: false,
                      expectedVersion: myPledge.version,
                      clientRequestId,
                    })
                  }
                >
                  <p className="text-body">
                    {t('No money is posted by withdrawal.')}
                  </p>
                </ModuleActionForm>
              ) : null}
            </details>
            <details>
              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                {t('Report Payment or In-kind Support')}
              </summary>
              <ModuleActionForm
                action={actions.contribution}
                idempotent
                submitLabel={t('Send for Review')}
                input={(form, clientRequestId) =>
                  campaignContributionInputSchema.parse({
                    campaignId: summary.campaign.id,
                    supportKind: form.get('supportKind'),
                    counterparty: String(form.get('counterparty') ?? ''),
                    amountPaise: Number(form.get('amountPaise') ?? 0),
                    externalReference:
                      String(form.get('externalReference') ?? '') || null,
                    evidenceReference:
                      String(form.get('evidenceReference') ?? '') || null,
                    description: String(form.get('description') ?? ''),
                    recognitionEnabled: form.get('recognitionEnabled') === 'on',
                    clientRequestId,
                  })
                }
              >
                <div className="grid gap-space-3 medium:grid-cols-2">
                  <SelectInput
                    id={`${id}-kind-${summary.campaign.id}`}
                    name="supportKind"
                    label={t('Support kind')}
                    options={EVENT_SUPPORT_KINDS.filter(
                      (kind) => kind !== 'sponsorship',
                    ).map((kind) => ({ value: kind, label: kind }))}
                    required
                  />
                  <TextInput
                    id={`${id}-counterparty-${summary.campaign.id}`}
                    name="counterparty"
                    label={t('Payer or helper name')}
                    required
                  />
                  <TextInput
                    id={`${id}-amount-${summary.campaign.id}`}
                    name="amountPaise"
                    type="number"
                    min={0}
                    step={1}
                    label={t('Amount in paise (zero for in-kind)')}
                    required
                  />
                  <TextInput
                    id={`${id}-reference-${summary.campaign.id}`}
                    name="externalReference"
                    label={t('External reference (required for cash)')}
                  />
                  <TextInput
                    id={`${id}-evidence-${summary.campaign.id}`}
                    name="evidenceReference"
                    label={t('Evidence reference (optional)')}
                  />
                </div>
                <TextAreaInput
                  id={`${id}-description-${summary.campaign.id}`}
                  name="description"
                  label={t('Description')}
                  required
                />
                <label className="flex min-h-12 items-center gap-space-2 text-body">
                  <input type="checkbox" name="recognitionEnabled" />
                  {t('Allow my name in the supporter list')}
                </label>
                <p className="text-caption text-ink-muted">
                  {t('Awaiting verification is not a confirmed collection.')}
                </p>
              </ModuleActionForm>
            </details>
            {summary.contributions.some(({ is_mine }) => is_mine) ? (
              <div>
                <p className="font-semibold">{t('My references')}</p>
                <ul className="grid gap-space-1">
                  {summary.contributions
                    .filter(({ is_mine }) => is_mine)
                    .map((contribution) => (
                      <li key={contribution.id} className="text-body">
                        {contribution.support_kind} · {contribution.status} ·{' '}
                        {contribution.amount_paise} paise
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}
            {myConfirmedSupport.map((contribution) => (
              <ModuleActionForm
                action={actions.withdrawRecognition}
                key={`recognition-${contribution.id}`}
                submitLabel={t('Withdraw Future Recognition')}
                input={() =>
                  campaignRecognitionWithdrawInputSchema.parse({
                    contributionId: contribution.id,
                    expectedVersion: contribution.version,
                  })
                }
              >
                <p className="text-caption text-ink-muted">
                  {t(
                    'The verified payment reference stays unchanged. Only your future supporter name is withdrawn.',
                  )}
                </p>
              </ModuleActionForm>
            ))}
          </Card>
        );
      })}
    </section>
  );
}
