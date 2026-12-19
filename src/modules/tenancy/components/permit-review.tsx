// Review renovation authority, party decisions and dated worker admission.
'use client';
import { useId, useState } from 'react';
import {
  changeTenancyPermitAction,
  confirmTenancyPermitTermsAction,
  decideTenancyPermitAction,
  proposeTenancyPermitAction,
} from '@/app/(resident)/tenancy/actions';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import type { CertificateApplicationWorkspace } from '@/modules/tenancy/schemas/transfers/application-validation';
import {
  permitChangeInputSchema,
  permitConfirmationInputSchema,
  permitDecisionInputSchema,
  permitProposeInputSchema,
  type PermitWorkspace,
} from '@/modules/tenancy/schemas/transfers/permit-validation';
import { PermitPasses } from '@/modules/visitor/components/permit-passes';
import { useTenancyPresentation } from './presentation';

function formText(form: FormData, key: string, nullable = false) {
  const value = form.get(key);
  if (typeof value !== 'string' || !value.trim()) return nullable ? null : '';
  return value.trim();
}

export function PermitReview({
  applications,
  workspace,
}: {
  applications: CertificateApplicationWorkspace;
  workspace: PermitWorkspace;
}) {
  const { t, date } = useTenancyPresentation();
  const id = useId();
  const renovationApplications = applications.applications.filter(
    (application) =>
      application.purpose === 'renovation' &&
      ['approved', 'issued'].includes(application.status),
  );
  const [applicationId, setApplicationId] = useState(
    renovationApplications[0]?.id ?? '',
  );
  const selectedApplication = renovationApplications.find(
    (application) => application.id === applicationId,
  );
  const households = workspace.households.filter(
    (household) =>
      household.unit_id === selectedApplication?.unit_id &&
      ['owner', 'tenant'].includes(household.relationship),
  );
  const [payerIds, setPayerIds] = useState<string[]>([]);
  return (
    <section className="grid min-w-0 gap-space-5" id="renovation-permits">
      <header className="grid gap-space-2">
        <h2 className="text-heading font-semibold">
          {t('Renovation Permits')}
        </h2>
        <p className="text-body text-ink-muted">
          {t(
            'Work authority, payer agreement, the approved roster and gate admission are separate checks. No permit permits entry by itself.',
          )}
        </p>
      </header>
      {!workspace.visitor_enabled ? (
        <Banner tone="warning" title={t('Manual Gate Checks Required')}>
          {t(
            'Visitor is off. Homeish can show the approved roster and window, but the gate must perform manual checks. No in-app admission is available.',
          )}
        </Banner>
      ) : null}
      {workspace.can_apply && workspace.can_write ? (
        <Card title={t('Propose Renovation')}>
          {selectedApplication ? (
            <ModuleActionForm
              action={proposeTenancyPermitAction}
              idempotent
              submitLabel={t('Submit Permit for Review')}
              input={(form, clientRequestId) =>
                permitProposeInputSchema.parse({
                  applicationId,
                  scope: formText(form, 'scope'),
                  startsOn: formText(form, 'startsOn'),
                  endsOn: formText(form, 'endsOn'),
                  allowedStartTime: formText(form, 'allowedStartTime'),
                  allowedEndTime: formText(form, 'allowedEndTime'),
                  allowedWeekdays: form.getAll('allowedWeekdays').map(Number),
                  excludedDates: (formText(form, 'excludedDates') ?? '')
                    .split(',')
                    .map((value) => value.trim())
                    .filter(Boolean),
                  debrisTerms: formText(form, 'debrisTerms'),
                  restrictions: formText(form, 'restrictions', true),
                  payerShares: payerIds.map((membershipId) => ({
                    membershipId,
                    amountPaise: Number(
                      form.get(`payer-${membershipId}`) ?? '0',
                    ),
                  })),
                  ownerNotificationReference: formText(
                    form,
                    'ownerNotificationReference',
                    true,
                  ),
                  workEvidenceReference: formText(
                    form,
                    'workEvidenceReference',
                  ),
                  tenantScheduleConfirmed: false,
                  workers: (formText(form, 'workers') ?? '')
                    .split('\n')
                    .map((line) => line.trim())
                    .filter(Boolean)
                    .map((line) => {
                      const [name, trade] = line
                        .split('|')
                        .map((value) => value.trim());
                      return {
                        id: null,
                        name: name ?? '',
                        trade: trade ?? '',
                        active: true,
                      };
                    }),
                  beforeInspectionPassed: false,
                  clientRequestId,
                })
              }
            >
              <SelectInput
                id={`${id}-application`}
                label={t('Approved Renovation Application')}
                onChange={(event) => {
                  setApplicationId(event.currentTarget.value);
                  setPayerIds([]);
                }}
                options={renovationApplications.map((application) => ({
                  value: application.id,
                  label: `${application.unit_number} · ${t(application.status)}`,
                }))}
                value={applicationId}
              />
              <TextInput
                id={`${id}-scope`}
                label={t('Exact Work Scope')}
                maxLength={2000}
                name="scope"
                required
              />
              <div className="grid gap-space-2 md:grid-cols-2">
                <TextInput
                  id={`${id}-start`}
                  label={t('Work Starts')}
                  name="startsOn"
                  type="date"
                  required
                />
                <TextInput
                  id={`${id}-end`}
                  label={t('Work Ends')}
                  name="endsOn"
                  type="date"
                  required
                />
                <TextInput
                  id={`${id}-start-time`}
                  label={t('Local Start Time')}
                  name="allowedStartTime"
                  type="time"
                  required
                />
                <TextInput
                  id={`${id}-end-time`}
                  label={t('Local End Time')}
                  name="allowedEndTime"
                  type="time"
                  required
                />
              </div>
              <fieldset className="grid gap-space-2">
                <legend className="text-body-strong">
                  {t('Allowed Days')}
                </legend>
                {[
                  ['1', 'Monday'],
                  ['2', 'Tuesday'],
                  ['3', 'Wednesday'],
                  ['4', 'Thursday'],
                  ['5', 'Friday'],
                  ['6', 'Saturday'],
                  ['7', 'Sunday'],
                ].map(([value, label]) => (
                  <label
                    className="flex min-h-12 items-center gap-space-2"
                    key={value}
                  >
                    <input
                      defaultChecked={value !== '7'}
                      name="allowedWeekdays"
                      type="checkbox"
                      value={value}
                    />
                    {t(label!)}
                  </label>
                ))}
              </fieldset>
              <TextInput
                id={`${id}-excluded`}
                label={t(
                  'Excluded Dates (Optional, comma-separated YYYY-MM-DD)',
                )}
                name="excludedDates"
              />
              <TextInput
                id={`${id}-debris`}
                label={t('Debris and Common-area Terms')}
                maxLength={1000}
                name="debrisTerms"
                required
              />
              <TextInput
                id={`${id}-restrictions`}
                label={t('Other Restrictions (Optional)')}
                maxLength={2000}
                name="restrictions"
              />
              <fieldset className="grid gap-space-2">
                <legend className="text-body-strong">
                  {t('Named Payers (Owner Agreement Required)')}
                </legend>
                {households
                  .filter((household) => household.relationship === 'owner')
                  .map((household) => (
                    <label
                      className="grid min-h-12 gap-space-1"
                      key={household.membership_id}
                    >
                      <span>
                        <input
                          checked={payerIds.includes(household.membership_id)}
                          onChange={(event) =>
                            setPayerIds((current) =>
                              event.currentTarget.checked
                                ? [...current, household.membership_id]
                                : current.filter(
                                    (candidate) =>
                                      candidate !== household.membership_id,
                                  ),
                            )
                          }
                          type="checkbox"
                        />{' '}
                        {household.name}
                      </span>
                      {payerIds.includes(household.membership_id) ? (
                        <input
                          aria-label={t('Paise for {name}', {
                            name: household.name,
                          })}
                          className="min-h-12 rounded-md border border-rule px-space-3"
                          min={0}
                          name={`payer-${household.membership_id}`}
                          placeholder={t('Amount in paise')}
                          type="number"
                        />
                      ) : null}
                    </label>
                  ))}
              </fieldset>
              <TextInput
                id={`${id}-notification`}
                label={t(
                  'Outside Owner Notification Reference (If No In-app Recipient)',
                )}
                maxLength={160}
                name="ownerNotificationReference"
              />
              <TextInput
                id={`${id}-evidence`}
                label={t('Work Evidence Reference')}
                maxLength={500}
                name="workEvidenceReference"
                required
              />
              <label className="grid gap-space-1 text-body-strong">
                {t('Approved Worker Roster')}
                <textarea
                  className="min-h-32 rounded-md border border-rule px-space-3 py-space-2"
                  name="workers"
                  placeholder={t('One per line: Worker name | Trade')}
                  required
                />
              </label>
              <Banner tone="neutral">
                {t(
                  'The before-work inspection is recorded separately. The tenant confirms the schedule; each named paying owner confirms only their amount.',
                )}
              </Banner>
            </ModuleActionForm>
          ) : (
            <EmptyState
              description={t(
                'A renovation certificate application must be approved before a permit can be proposed.',
              )}
              title={t('No Approved Renovation Application')}
            />
          )}
        </Card>
      ) : null}
      <Card title={t('Permit History')}>
        {workspace.permits.length ? (
          workspace.permits.map((permit) => (
            <article
              className="grid gap-space-3 border-b border-rule py-space-4"
              key={permit.id}
            >
              <h3 className="text-body-strong">
                {permit.unit_number} · {t(permit.scope)}
              </h3>
              <p className="text-caption text-ink-muted">
                {date(permit.starts_on)} → {date(permit.ends_on)} ·{' '}
                {permit.allowed_start_time}–{permit.allowed_end_time} ·{' '}
                {t(permit.status)}
              </p>
              <p className="text-body">{permit.debris_terms}</p>
              <div className="grid gap-space-1">
                <p className="text-caption">
                  {t('Payer confirmed')}:{' '}
                  {permit.payer_confirmed ? t('Yes') : t('No')}
                  {' · '}
                  {t('Owner notified')}:{' '}
                  {permit.owner_notified ? t('Yes') : t('No')}
                  {' · '}
                  {t('Schedule confirmed')}:{' '}
                  {permit.tenant_schedule_confirmed ? t('Yes') : t('No')}
                  {' · '}
                  {t('Before-check passed')}:{' '}
                  {permit.before_inspection_passed ? t('Yes') : t('No')}
                </p>
              </div>
              {permit.can_confirm && permit.status === 'proposed' ? (
                <div className="grid gap-space-2 md:grid-cols-2">
                  {(['payer', 'tenant_schedule'] as const).map((kind) => (
                    <ModuleActionForm
                      action={confirmTenancyPermitTermsAction}
                      key={kind}
                      submitLabel={t(
                        kind === 'payer'
                          ? 'Confirm My Payer Amount'
                          : 'Confirm Work Schedule',
                      )}
                      input={() =>
                        permitConfirmationInputSchema.parse({
                          permitId: permit.id,
                          expectedVersion: permit.version,
                          decisionKind: kind,
                          accepted: true,
                          outsideReference: null,
                        })
                      }
                    >
                      {null}
                    </ModuleActionForm>
                  ))}
                </div>
              ) : null}
              {permit.can_manage &&
              workspace.can_write &&
              permit.status === 'proposed' ? (
                <div className="grid gap-space-2 md:grid-cols-2">
                  {(['approved', 'refused'] as const).map((decision) => (
                    <ModuleActionForm
                      action={decideTenancyPermitAction}
                      confirmReason={
                        decision === 'refused'
                          ? {
                              field: 'reason',
                              label: t('Refusal Reason'),
                              maxLength: 1000,
                            }
                          : undefined
                      }
                      key={decision}
                      submitLabel={t(
                        decision === 'approved'
                          ? 'Approve Permit'
                          : 'Refuse Permit',
                      )}
                      input={(form) =>
                        permitDecisionInputSchema.parse({
                          permitId: permit.id,
                          expectedVersion: permit.version,
                          decision,
                          reason:
                            decision === 'approved' ? null : form.get('reason'),
                        })
                      }
                    >
                      {null}
                    </ModuleActionForm>
                  ))}
                </div>
              ) : null}
              {permit.can_manage &&
              workspace.can_write &&
              ['approved', 'suspended'].includes(permit.status) ? (
                <ModuleActionForm
                  action={changeTenancyPermitAction}
                  confirmReason={{
                    field: 'reason',
                    label: t('Change Reason'),
                    maxLength: 1000,
                  }}
                  submitLabel={t(
                    permit.status === 'approved'
                      ? 'Suspend Permit'
                      : 'Resume Permit',
                  )}
                  input={(form) =>
                    permitChangeInputSchema.parse({
                      permitId: permit.id,
                      expectedVersion: permit.version,
                      action:
                        permit.status === 'approved' ? 'suspend' : 'resume',
                      reason: form.get('reason'),
                      startsOn: null,
                      endsOn: null,
                      allowedStartTime: null,
                      allowedEndTime: null,
                      workers: null,
                    })
                  }
                >
                  {null}
                </ModuleActionForm>
              ) : null}
              <PermitPasses
                permit={permit}
                today={workspace.today}
                visitorEnabled={workspace.visitor_enabled}
              />
            </article>
          ))
        ) : (
          <EmptyState
            description={t(
              'A proposed, approved or suspended renovation permit will appear here.',
            )}
            title={t('No Renovation Permit')}
          />
        )}
      </Card>
    </section>
  );
}
