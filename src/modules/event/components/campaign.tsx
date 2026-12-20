// Manage campaign drafts, audiences, volunteers, supplier commitments and shared venue reservations.
'use client';
import { useId } from 'react';
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import { useUiTranslator } from '@/components/ui/language';
import {
  campaignCancelInputSchema,
  campaignContributionInputSchema,
  campaignInputSchema,
  campaignPublishInputSchema,
  campaignSupplierInputSchema,
  campaignVenueInputSchema,
  campaignVenueReleaseInputSchema,
  campaignVolunteerAssignInputSchema,
  type EventCampaign,
  type EventCampaignList,
  type EventCampaignSummary,
} from '@/modules/event/schemas/campaigns';

export type CampaignAdminActions = {
  save: ModuleFormAction;
  publish: ModuleFormAction;
  cancel: ModuleFormAction;
  assignVolunteer: ModuleFormAction;
  saveSupplier: ModuleFormAction;
  reserveVenue: ModuleFormAction;
  releaseVenue: ModuleFormAction;
  submitSponsorship: ModuleFormAction;
};

type EventOption = { id: string; title: string };
type BlockOption = { blockId: string; name: string };

function CampaignForm({
  campaign,
  events,
  blocks,
  actions,
}: {
  campaign: EventCampaign | null;
  events: readonly EventOption[];
  blocks: readonly BlockOption[];
  actions: CampaignAdminActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.save}
      idempotent
      submitLabel={campaign ? t('Save Campaign') : t('Add Campaign')}
      input={(form, clientRequestId) =>
        campaignInputSchema.parse({
          campaignId: campaign?.id ?? null,
          eventId: String(form.get('eventId') ?? '') || null,
          title: String(form.get('title') ?? ''),
          purpose: String(form.get('purpose') ?? ''),
          audienceScope: form.get('audienceScope'),
          blockIds: form.getAll('blockIds').map(String),
          targetPaise:
            form.get('targetPaise') === ''
              ? null
              : Number(form.get('targetPaise')),
          budgetPaise: Number(form.get('budgetPaise') ?? 0),
          restrictedTerms: String(form.get('restrictedTerms') ?? ''),
          venueLabel: String(form.get('venueLabel') ?? '') || null,
          expectedVersion: campaign?.version ?? null,
          clientRequestId,
        })
      }
    >
      <div className="grid gap-space-3 medium:grid-cols-2">
        <SelectInput
          id={`${id}-event`}
          name="eventId"
          label={t('Linked event (optional)')}
          defaultValue={campaign?.event_id ?? ''}
          options={[
            { value: '', label: t('Standalone cause') },
            ...events.map((event) => ({ value: event.id, label: event.title })),
          ]}
        />
        <TextInput
          id={`${id}-title`}
          name="title"
          label={t('Campaign title')}
          defaultValue={campaign?.title}
          required
        />
        <SelectInput
          id={`${id}-audience`}
          name="audienceScope"
          label={t('Audience')}
          defaultValue={campaign?.audience_scope ?? 'all'}
          options={[
            { value: 'all', label: t('Every active flat') },
            { value: 'event', label: t('Linked event audience') },
            { value: 'blocks', label: t('Selected blocks') },
          ]}
          required
        />
        <TextInput
          id={`${id}-target`}
          name="targetPaise"
          type="number"
          min={1}
          step={1}
          label={t('Target in paise (optional)')}
          defaultValue={campaign?.target_paise ?? ''}
        />
        <TextInput
          id={`${id}-budget`}
          name="budgetPaise"
          type="number"
          min={0}
          step={1}
          label={t('Budget in paise')}
          defaultValue={campaign?.budget_paise ?? '0'}
          required
        />
        <TextInput
          id={`${id}-venue`}
          name="venueLabel"
          label={t('Venue label (optional)')}
          defaultValue={campaign?.venue_label ?? ''}
        />
      </div>
      <TextAreaInput
        id={`${id}-purpose`}
        name="purpose"
        label={t('Purpose')}
        defaultValue={campaign?.purpose}
        required
      />
      <TextAreaInput
        id={`${id}-terms`}
        name="restrictedTerms"
        label={t('Restricted terms')}
        defaultValue={campaign?.restricted_terms}
        required
      />
      {blocks.length ? (
        <fieldset className="grid gap-space-2">
          <legend className="text-body-strong">
            {t('Blocks for a selected-block campaign')}
          </legend>
          {blocks.map((block) => (
            <label
              key={block.blockId}
              className="flex min-h-12 items-center gap-space-2 text-body"
            >
              <input type="checkbox" name="blockIds" value={block.blockId} />
              {block.name}
            </label>
          ))}
        </fieldset>
      ) : null}
    </ModuleActionForm>
  );
}

function SupplierForm({
  campaign,
  actions,
}: {
  campaign: EventCampaign;
  actions: CampaignAdminActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.saveSupplier}
      idempotent
      submitLabel={t('Save Supplier Commitment')}
      input={(form, clientRequestId) =>
        campaignSupplierInputSchema.parse({
          campaignId: campaign.id,
          supplierId: null,
          supplierName: String(form.get('supplierName') ?? ''),
          description: String(form.get('description') ?? ''),
          amountPaise: Number(form.get('amountPaise') ?? 0),
          dueDate: String(form.get('dueDate') ?? '') || null,
          status: form.get('status'),
          expectedVersion: null,
          clientRequestId,
        })
      }
    >
      <div className="grid gap-space-3 medium:grid-cols-2">
        <TextInput
          id={`${id}-name`}
          name="supplierName"
          label={t('Supplier name')}
          required
        />
        <TextInput
          id={`${id}-amount`}
          name="amountPaise"
          type="number"
          min={1}
          step={1}
          label={t('Commitment in paise')}
          required
        />
        <TextInput
          id={`${id}-due`}
          name="dueDate"
          type="date"
          label={t('Due date (optional)')}
        />
        <SelectInput
          id={`${id}-status`}
          name="status"
          label={t('Commitment state')}
          defaultValue="planned"
          options={[
            { value: 'planned', label: t('Planned') },
            { value: 'committed', label: t('Committed') },
          ]}
          required
        />
      </div>
      <TextAreaInput
        id={`${id}-description`}
        name="description"
        label={t('Supplier commitment')}
        required
      />
    </ModuleActionForm>
  );
}

function SponsorshipForm({
  campaign,
  actions,
}: {
  campaign: EventCampaign;
  actions: CampaignAdminActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.submitSponsorship}
      idempotent
      submitLabel={t('Record External Sponsorship')}
      input={(form, clientRequestId) =>
        campaignContributionInputSchema.parse({
          campaignId: campaign.id,
          supportKind: 'sponsorship',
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
        <TextInput
          id={`${id}-sponsor`}
          label={t('Sponsor')}
          name="counterparty"
          required
        />
        <TextInput
          id={`${id}-sponsor-amount`}
          inputMode="numeric"
          label={t('Sponsorship amount in paise')}
          min={1}
          name="amountPaise"
          type="number"
          required
        />
        <TextInput
          id={`${id}-sponsor-reference`}
          label={t('External sponsorship reference')}
          name="externalReference"
          required
        />
        <TextInput
          id={`${id}-sponsor-evidence`}
          label={t('Sponsorship evidence reference')}
          name="evidenceReference"
        />
      </div>
      <TextAreaInput
        id={`${id}-sponsor-description`}
        label={t('Sponsorship description')}
        name="description"
        required
      />
      <label className="flex min-h-12 items-center gap-space-2 text-body">
        <input name="recognitionEnabled" type="checkbox" />
        {t('Record documented consent to publish the sponsor name')}
      </label>
      <p className="text-caption text-ink-muted">
        {t(
          'Recognition starts off. Keep the sponsor name private until consent is explicitly recorded.',
        )}
      </p>
    </ModuleActionForm>
  );
}

export function EventCampaignAdminWorkspace({
  list,
  summaries,
  events,
  blocks,
  actions,
}: {
  list: EventCampaignList;
  summaries: readonly EventCampaignSummary[];
  events: readonly EventOption[];
  blocks: readonly BlockOption[];
  actions?: CampaignAdminActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  const canManage = list.can_manage && actions !== undefined;
  return (
    <Card
      title={t('Campaigns and Voluntary Funds')}
      description={t(
        'Pledges and payment references remain private. Confirmed Accounts receipts alone count as collected money.',
      )}
    >
      {list.campaigns.length === 0 ? (
        <Banner tone="neutral" title={t('No campaigns yet')}>
          {t(
            'Plan an event-linked or standalone cause before accepting support.',
          )}
        </Banner>
      ) : (
        <ul className="grid gap-space-3">
          {list.campaigns.map((campaign) => {
            const summary = summaries.find(
              (item) => item.campaign.id === campaign.id,
            );
            return (
              <li
                key={campaign.id}
                className="grid gap-space-3 rounded-md border border-rule p-space-4"
              >
                <div className="flex flex-wrap justify-between gap-space-2">
                  <div>
                    <p className="font-semibold">{campaign.title}</p>
                    <p className="text-caption text-ink-muted">
                      {campaign.audience_scope} · {campaign.status}
                    </p>
                  </div>
                  {campaign.status === 'draft' && canManage ? (
                    <ModuleActionForm
                      action={actions.publish}
                      submitLabel={t('Publish Campaign')}
                      input={() =>
                        campaignPublishInputSchema.parse({
                          campaignId: campaign.id,
                          expectedVersion: campaign.version,
                        })
                      }
                    >
                      <p className="text-caption text-ink-muted">
                        {t('Publish only after checking audience and terms.')}
                      </p>
                    </ModuleActionForm>
                  ) : null}
                  {campaign.status !== 'cancelled' &&
                  campaign.status !== 'closed' &&
                  canManage ? (
                    <details>
                      <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                        {t('Cancel Campaign')}
                      </summary>
                      <ModuleActionForm
                        action={actions.cancel}
                        submitLabel={t('Cancel Campaign')}
                        input={(form) =>
                          campaignCancelInputSchema.parse({
                            campaignId: campaign.id,
                            expectedVersion: campaign.version,
                            reason: String(form.get('reason') ?? ''),
                          })
                        }
                      >
                        <TextAreaInput
                          id={`campaign-cancel-${campaign.id}`}
                          name="reason"
                          label={t('Cancellation reason')}
                          required
                        />
                        <p className="text-caption text-ink-muted">
                          {t(
                            'Release the shared venue first. Existing confirmed money and external refunds remain available.',
                          )}
                        </p>
                      </ModuleActionForm>
                    </details>
                  ) : null}
                </div>
                <p className="text-body">{campaign.purpose}</p>
                {summary ? (
                  <dl className="grid gap-space-2 text-body medium:grid-cols-2">
                    <div>
                      <dt className="text-caption text-ink-muted">
                        {t('Verified collected')}
                      </dt>
                      <dd>
                        {formatLocalizedCurrency(
                          summary.snapshot.collected_paise,
                          locale ?? 'en',
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-caption text-ink-muted">
                        {t('Pledges, not debt')}
                      </dt>
                      <dd>
                        {formatLocalizedCurrency(
                          summary.snapshot.pledged_paise,
                          locale ?? 'en',
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-caption text-ink-muted">
                        {t('Committed spend')}
                      </dt>
                      <dd>
                        {formatLocalizedCurrency(
                          summary.snapshot.committed_paise,
                          locale ?? 'en',
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-caption text-ink-muted">
                        {t('Restricted balance')}
                      </dt>
                      <dd>
                        {formatLocalizedCurrency(
                          summary.snapshot.restricted_paise,
                          locale ?? 'en',
                        )}
                      </dd>
                    </div>
                  </dl>
                ) : null}
                {canManage ? (
                  <details>
                    <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                      {t('Campaign operations')}
                    </summary>
                    <div className="grid gap-space-4 pt-space-3">
                      <CampaignForm
                        campaign={campaign}
                        events={events}
                        blocks={blocks}
                        actions={actions}
                      />
                      <SupplierForm campaign={campaign} actions={actions} />
                      <SponsorshipForm campaign={campaign} actions={actions} />
                      {!summary?.campaign.venue_reserved ? (
                        <ModuleActionForm
                          action={actions.reserveVenue}
                          idempotent
                          submitLabel={t('Reserve Shared Venue')}
                          input={(form, clientRequestId) =>
                            campaignVenueInputSchema.parse({
                              campaignId: campaign.id,
                              amenityId: String(form.get('amenityId') ?? ''),
                              startsAt: new Date(
                                `${String(form.get('startsAt') ?? '')}:00+05:30`,
                              ).toISOString(),
                              endsAt: new Date(
                                `${String(form.get('endsAt') ?? '')}:00+05:30`,
                              ).toISOString(),
                              attendance: Number(form.get('attendance') ?? 0),
                              clientRequestId,
                            })
                          }
                        >
                          <div className="grid gap-space-3 medium:grid-cols-2">
                            <TextInput
                              id={`venue-${campaign.id}`}
                              name="amenityId"
                              label={t('Amenity ID')}
                              required
                            />
                            <TextInput
                              id={`attendance-${campaign.id}`}
                              name="attendance"
                              type="number"
                              min={1}
                              label={t('Attendance')}
                              required
                            />
                            <TextInput
                              id={`venue-start-${campaign.id}`}
                              name="startsAt"
                              type="datetime-local"
                              label={t('Start (IST)')}
                              required
                            />
                            <TextInput
                              id={`venue-end-${campaign.id}`}
                              name="endsAt"
                              type="datetime-local"
                              label={t('End (IST)')}
                              required
                            />
                          </div>
                        </ModuleActionForm>
                      ) : (
                        <ModuleActionForm
                          action={actions.releaseVenue}
                          submitLabel={t('Release Campaign Venue')}
                          input={() =>
                            campaignVenueReleaseInputSchema.parse({
                              campaignId: campaign.id,
                              expectedVersion: summary.campaign.version,
                            })
                          }
                        >
                          <p className="text-body">
                            {t(
                              'Release is explicit and leaves the original facility history.',
                            )}
                          </p>
                        </ModuleActionForm>
                      )}
                      {summary?.volunteers
                        .filter(({ status }) => status === 'opted_in')
                        .map((volunteer) => (
                          <ModuleActionForm
                            key={volunteer.id}
                            action={actions.assignVolunteer}
                            submitLabel={t('Assign Volunteer')}
                            input={(form) =>
                              campaignVolunteerAssignInputSchema.parse({
                                volunteerId: volunteer.id,
                                assignedWork: String(
                                  form.get('assignedWork') ?? '',
                                ),
                                expectedVersion: volunteer.version,
                              })
                            }
                          >
                            <TextInput
                              id={`volunteer-work-${volunteer.id}`}
                              name="assignedWork"
                              label={t('Volunteer work')}
                              required
                            />
                          </ModuleActionForm>
                        ))}
                    </div>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {canManage ? (
        <details className="pt-space-4">
          <summary className="min-h-12 cursor-pointer content-center text-brand underline">
            {t('Add Campaign')}
          </summary>
          <div className="pt-space-3">
            <CampaignForm
              campaign={null}
              events={events}
              blocks={blocks}
              actions={actions}
            />
          </div>
        </details>
      ) : null}
    </Card>
  );
}
