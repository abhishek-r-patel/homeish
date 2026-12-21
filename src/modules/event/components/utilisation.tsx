// Review campaign proof, bound Accounts links and publish immutable interim/final totals.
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
  campaignContributionReviewInputSchema,
  campaignDispositionInputSchema,
  campaignPublicationInputSchema,
  campaignRecognitionWithdrawInputSchema,
  campaignRefundInputSchema,
  campaignSpendInputSchema,
  type EventCampaignSummary,
} from '@/modules/event/schemas/campaigns';

export type CampaignFinanceActions = {
  reviewContribution: ModuleFormAction;
  linkSpend: ModuleFormAction;
  recordRefund: ModuleFormAction;
  saveDisposition: ModuleFormAction;
  publishUtilisation: ModuleFormAction;
  withdrawRecognition: ModuleFormAction;
};

export function EventCampaignUtilisation({
  summaries,
  actions,
}: {
  summaries: readonly EventCampaignSummary[];
  actions?: CampaignFinanceActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <section className="grid gap-space-5">
      {summaries.map((summary) => {
        const pending = summary.contributions.filter(
          ({ status }) => status === 'submitted',
        );
        const sponsored = summary.contributions.filter(
          (contribution) =>
            contribution.is_mine &&
            contribution.support_kind === 'sponsorship' &&
            contribution.status === 'confirmed',
        );
        return (
          <Card
            key={summary.campaign.id}
            title={`${summary.campaign.title} · ${t('Utilisation')}`}
          >
            <Banner tone="info" title={t('Audience-safe totals')}>
              {t(
                'Confirmed collections, commitments, spent, refunds and restricted amounts stay separate. Donor names and proof remain private.',
              )}
            </Banner>
            <dl className="grid gap-space-2 text-body medium:grid-cols-3">
              {[
                ['Collected', summary.snapshot.collected_paise],
                ['Pledged only', summary.snapshot.pledged_paise],
                ['Committed', summary.snapshot.committed_paise],
                ['Spent', summary.snapshot.spent_paise],
                ['Refunded', summary.snapshot.refund_paise],
                ['Restricted', summary.snapshot.restricted_paise],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <dt className="text-caption text-ink-muted">
                    {t(String(label))}
                  </dt>
                  <dd>{String(value)} paise</dd>
                </div>
              ))}
            </dl>
            {actions ? (
              <>
                <details>
                  <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                    {t('Review Contributions')} ({pending.length})
                  </summary>
                  <div className="grid gap-space-3 pt-space-3">
                    {pending.length === 0 ? (
                      <p className="text-body text-ink-muted">
                        {t('No references are awaiting review.')}
                      </p>
                    ) : null}
                    {pending.map((contribution) => (
                      <div
                        key={contribution.id}
                        className="rounded-md border border-rule p-space-4"
                      >
                        <p className="font-semibold">
                          {contribution.counterparty ?? t('Private supporter')}{' '}
                          · {contribution.support_kind}
                        </p>
                        <p className="text-body">
                          {contribution.amount_paise} paise ·{' '}
                          {contribution.reference ?? t('In-kind description')}
                        </p>
                        <ModuleActionForm
                          action={actions.reviewContribution}
                          submitLabel={t('Confirm Contribution')}
                          input={(form) =>
                            campaignContributionReviewInputSchema.parse({
                              contributionId: contribution.id,
                              decision: 'confirm',
                              reason: null,
                              allocationPaise:
                                contribution.support_kind === 'in_kind'
                                  ? null
                                  : Number(form.get('allocationPaise') ?? 0),
                              expenseEntryId:
                                String(form.get('expenseEntryId') ?? '') ||
                                null,
                              accountId:
                                String(form.get('accountId') ?? '') || null,
                              receivedOn:
                                String(form.get('receivedOn') ?? '') || null,
                              expectedVersion: contribution.version,
                              clientRequestId: crypto.randomUUID(),
                            })
                          }
                        >
                          {contribution.support_kind === 'in_kind' ? (
                            <p className="text-caption text-ink-muted">
                              {t(
                                'Confirm the description; no Accounts receipt is created.',
                              )}
                            </p>
                          ) : (
                            <div className="grid gap-space-3 medium:grid-cols-2">
                              <TextInput
                                id={`${id}-allocation-${contribution.id}`}
                                name="allocationPaise"
                                type="number"
                                min={1}
                                max={Number(contribution.amount_paise)}
                                label={t('Verified allocation in paise')}
                                required
                              />
                              <SelectInput
                                id={`${id}-receipt-${contribution.id}`}
                                name="expenseEntryId"
                                label={t(
                                  'Existing Accounts receipt (optional)',
                                )}
                                options={[
                                  { value: '', label: t('Create new receipt') },
                                  ...summary.receipts.map((receipt) => ({
                                    value: receipt.id,
                                    label: `${receipt.counterparty} · ${receipt.available_paise} paise available`,
                                  })),
                                ]}
                              />
                              <SelectInput
                                id={`${id}-account-${contribution.id}`}
                                name="accountId"
                                label={t('Account for a new receipt')}
                                options={[
                                  {
                                    value: '',
                                    label: t('Use an existing receipt'),
                                  },
                                  ...summary.accounts.map((account) => ({
                                    value: account.id,
                                    label: account.name,
                                  })),
                                ]}
                              />
                              <TextInput
                                id={`${id}-received-${contribution.id}`}
                                name="receivedOn"
                                type="date"
                                label={t('Received date for a new receipt')}
                              />
                            </div>
                          )}
                        </ModuleActionForm>
                        <details>
                          <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                            {t('Return Contribution')}
                          </summary>
                          <ModuleActionForm
                            action={actions.reviewContribution}
                            submitLabel={t('Return for correction')}
                            input={(form) =>
                              campaignContributionReviewInputSchema.parse({
                                contributionId: contribution.id,
                                decision: 'return',
                                reason: String(form.get('reason') ?? ''),
                                allocationPaise: null,
                                expenseEntryId: null,
                                accountId: null,
                                receivedOn: null,
                                expectedVersion: contribution.version,
                                clientRequestId: crypto.randomUUID(),
                              })
                            }
                          >
                            <TextAreaInput
                              id={`${id}-return-${contribution.id}`}
                              name="reason"
                              label={t('Reason for return')}
                              required
                            />
                          </ModuleActionForm>
                        </details>
                      </div>
                    ))}
                  </div>
                </details>
                {sponsored.map((contribution) => (
                  <ModuleActionForm
                    action={actions.withdrawRecognition}
                    key={contribution.id}
                    submitLabel={t('Withdraw Sponsor Recognition')}
                    input={() =>
                      campaignRecognitionWithdrawInputSchema.parse({
                        contributionId: contribution.id,
                        expectedVersion: contribution.version,
                      })
                    }
                  >
                    <p className="text-caption text-ink-muted">
                      {t(
                        'Verified money stays unchanged. Only the future supporter name is withdrawn.',
                      )}
                    </p>
                  </ModuleActionForm>
                ))}
                <details>
                  <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                    {t('Link Accounts Spend, Refund or Restricted Balance')}
                  </summary>
                  <div className="grid gap-space-4 pt-space-3">
                    <ModuleActionForm
                      action={actions.linkSpend}
                      idempotent
                      submitLabel={t('Link Campaign Spend')}
                      input={(form, clientRequestId) =>
                        campaignSpendInputSchema.parse({
                          campaignId: summary.campaign.id,
                          commitmentId:
                            String(form.get('commitmentId') ?? '') || null,
                          expenseEntryId: String(
                            form.get('expenseEntryId') ?? '',
                          ),
                          amountPaise: Number(form.get('amountPaise') ?? 0),
                          clientRequestId,
                        })
                      }
                    >
                      <TextInput
                        id={`${id}-spend-entry-${summary.campaign.id}`}
                        name="expenseEntryId"
                        label={t('Accounts spend entry ID')}
                        required
                      />
                      <TextInput
                        id={`${id}-spend-amount-${summary.campaign.id}`}
                        name="amountPaise"
                        type="number"
                        min={1}
                        label={t('Spend allocation in paise')}
                        required
                      />
                      <SelectInput
                        id={`${id}-commitment-${summary.campaign.id}`}
                        name="commitmentId"
                        label={t('Supplier commitment (optional)')}
                        options={[
                          { value: '', label: t('No commitment') },
                          ...summary.suppliers.map((supplier) => ({
                            value: supplier.id,
                            label: `${supplier.supplier_name} · ${supplier.amount_paise} paise`,
                          })),
                        ]}
                      />
                    </ModuleActionForm>
                    <ModuleActionForm
                      action={actions.recordRefund}
                      idempotent
                      submitLabel={t('Record External Refund')}
                      input={(form, clientRequestId) =>
                        campaignRefundInputSchema.parse({
                          campaignId: summary.campaign.id,
                          contributionId:
                            String(form.get('contributionId') ?? '') || null,
                          amountPaise: Number(form.get('amountPaise') ?? 0),
                          refundedOn: String(form.get('refundedOn') ?? ''),
                          externalReference: String(
                            form.get('externalReference') ?? '',
                          ),
                          evidenceReference: String(
                            form.get('evidenceReference') ?? '',
                          ),
                          reason: String(form.get('reason') ?? ''),
                          clientRequestId,
                        })
                      }
                    >
                      <div className="grid gap-space-3 medium:grid-cols-2">
                        <TextInput
                          id={`${id}-refund-amount-${summary.campaign.id}`}
                          name="amountPaise"
                          type="number"
                          min={1}
                          label={t('Refund in paise')}
                          required
                        />
                        <TextInput
                          id={`${id}-refund-date-${summary.campaign.id}`}
                          name="refundedOn"
                          type="date"
                          label={t('Refunded on')}
                          required
                        />
                        <TextInput
                          id={`${id}-refund-contribution-${summary.campaign.id}`}
                          name="contributionId"
                          label={t('Contribution ID (optional)')}
                        />
                        <TextInput
                          id={`${id}-refund-reference-${summary.campaign.id}`}
                          name="externalReference"
                          label={t('External refund reference')}
                          required
                        />
                        <TextInput
                          id={`${id}-refund-proof-${summary.campaign.id}`}
                          name="evidenceReference"
                          label={t('Proof reference')}
                          required
                        />
                      </div>
                      <TextAreaInput
                        id={`${id}-refund-reason-${summary.campaign.id}`}
                        name="reason"
                        label={t('Reason')}
                        required
                      />
                    </ModuleActionForm>
                    <ModuleActionForm
                      action={actions.saveDisposition}
                      idempotent
                      submitLabel={t('Save Restricted Balance Decision')}
                      input={(form, clientRequestId) =>
                        campaignDispositionInputSchema.parse({
                          campaignId: summary.campaign.id,
                          dispositionKind: form.get('dispositionKind'),
                          amountPaise: Number(form.get('amountPaise') ?? 0),
                          authorityReference: String(
                            form.get('authorityReference') ?? '',
                          ),
                          consentReference:
                            String(form.get('consentReference') ?? '') || null,
                          reason: String(form.get('reason') ?? ''),
                          clientRequestId,
                        })
                      }
                    >
                      <div className="grid gap-space-3 medium:grid-cols-2">
                        <SelectInput
                          id={`${id}-disposition-${summary.campaign.id}`}
                          name="dispositionKind"
                          label={t('Disposition')}
                          options={[
                            {
                              value: 'carry_same_purpose',
                              label: t('Keep for the same restricted purpose'),
                            },
                            { value: 'refund', label: t('Refund') },
                            {
                              value: 'reassign',
                              label: t('Reassign with authority and consent'),
                            },
                          ]}
                          required
                        />
                        <TextInput
                          id={`${id}-disposition-amount-${summary.campaign.id}`}
                          name="amountPaise"
                          type="number"
                          min={1}
                          label={t('Amount in paise')}
                          required
                        />
                        <TextInput
                          id={`${id}-authority-${summary.campaign.id}`}
                          name="authorityReference"
                          label={t('Authority reference')}
                          required
                        />
                        <TextInput
                          id={`${id}-consent-${summary.campaign.id}`}
                          name="consentReference"
                          label={t('Consent reference (required to reassign)')}
                        />
                      </div>
                      <TextAreaInput
                        id={`${id}-disposition-reason-${summary.campaign.id}`}
                        name="reason"
                        label={t('Reason')}
                        required
                      />
                    </ModuleActionForm>
                  </div>
                </details>
                <div className="flex flex-wrap gap-space-3">
                  {(['interim', 'final'] as const).map((kind) => (
                    <ModuleActionForm
                      key={kind}
                      action={actions.publishUtilisation}
                      submitLabel={t(
                        kind === 'interim'
                          ? 'Publish Interim Statement'
                          : 'Publish Final Statement',
                      )}
                      input={() =>
                        campaignPublicationInputSchema.parse({
                          campaignId: summary.campaign.id,
                          publicationKind: kind,
                        })
                      }
                    >
                      <p className="text-caption text-ink-muted">
                        {t(
                          kind === 'interim'
                            ? 'Earlier statements remain available after superseding.'
                            : 'Final publication requires reconciled proof, venue release and a complete surplus decision.',
                        )}
                      </p>
                    </ModuleActionForm>
                  ))}
                </div>
              </>
            ) : null}
            {summary.versions.length ? (
              <details>
                <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                  {t('Published Statements')}
                </summary>
                <ul className="grid gap-space-2 pt-space-3">
                  {summary.versions.map((version) => (
                    <li key={version.id} className="text-body">
                      v{version.version} · {version.publication_kind} ·{' '}
                      {version.snapshot.collected_paise} collected ·{' '}
                      {version.snapshot.spent_paise} spent ·{' '}
                      {version.snapshot.refund_paise} refunded
                      {version.superseded_at ? ` · ${t('Superseded')}` : ''}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </Card>
        );
      })}
    </section>
  );
}
