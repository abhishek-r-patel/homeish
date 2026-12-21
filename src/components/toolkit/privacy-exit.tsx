// Show privacy requests, one-record holds and authorised society-copy controls.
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
  contactConsentInputSchema,
  exitCustodianReplaceInputSchema,
  exitReleaseInputSchema,
  exitReleaseRevokeInputSchema,
  exitReceiptInputSchema,
  exitInventoryInputSchema,
  privacyCaseDecisionInputSchema,
  privacyCaseAssignInputSchema,
  privacyCaseNominateInputSchema,
  privacyNominationResponseInputSchema,
  exitRequestInputSchema,
  preservationHoldInputSchema,
  preservationHoldExtendInputSchema,
  privacyCaseInputSchema,
  type ExitRequest,
  type ExitInventoryItem,
  type ExitReleaseSummary,
  type PreservationHold,
  type PrivacyWorkspace,
  type StorageSummary,
} from '@/core/schemas/privacy-exit';

export type PrivacyOwnActions = {
  openCase: ModuleFormAction;
  saveContactConsent: ModuleFormAction;
  nominateReviewer: ModuleFormAction;
  respondNomination: ModuleFormAction;
};
export type PrivacyAdminActions = {
  hold: ModuleFormAction;
  extendHold: ModuleFormAction;
  decideCase: ModuleFormAction;
  assignCase: ModuleFormAction;
  saveExit: ModuleFormAction;
  releaseExit: ModuleFormAction;
  prepareInventory: ModuleFormAction;
  recheckInventory: ModuleFormAction;
  revokeRelease: ModuleFormAction;
  recordReceipt: ModuleFormAction;
  replaceCustodian: ModuleFormAction;
  drill: ModuleFormAction;
};

export type PrivacyReviewerCandidate = {
  membership_id: string;
  user_id: string | null;
  full_name: string | null;
  roles: readonly string[];
};

export function PrivacyNominationControls({
  workspace,
  respondAction,
  decideAction,
}: {
  workspace: PrivacyWorkspace;
  respondAction: ModuleFormAction;
  decideAction: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const invited = workspace.nominations.filter(
    (nomination) => nomination.status === 'invited',
  );
  const acceptedCaseIds = new Set(
    workspace.nominations
      .filter((nomination) => nomination.status === 'accepted')
      .map((nomination) => nomination.case_id),
  );
  const acceptedCases = workspace.cases.filter(
    (privacyCase) =>
      acceptedCaseIds.has(privacyCase.id) &&
      privacyCase.case_kind === 'directory_protection' &&
      privacyCase.status === 'reviewing',
  );
  if (invited.length === 0 && acceptedCases.length === 0) return null;
  return (
    <Card title={t('Private Reviewer Nominations')}>
      {invited.map((nomination) => (
        <ModuleActionForm
          key={nomination.id}
          action={respondAction}
          submitLabel={t('Save Nomination Response')}
          input={(form) =>
            privacyNominationResponseInputSchema.parse({
              nominationId: nomination.id,
              accept: form.get('accept') === 'yes',
              expectedVersion: nomination.version,
            })
          }
        >
          <SelectInput
            id={`privacy-committee-nomination-${nomination.id}`}
            name="accept"
            label={t('Private reviewer nomination')}
            options={[
              { value: 'yes', label: t('Accept for this case') },
              { value: 'no', label: t('Decline for this case') },
            ]}
            required
          />
        </ModuleActionForm>
      ))}
      {acceptedCases.map((privacyCase) => (
        <ModuleActionForm
          key={`directory-review-${privacyCase.id}`}
          action={decideAction}
          submitLabel={t('Save Private Case Decision')}
          input={(form) =>
            privacyCaseDecisionInputSchema.parse({
              caseId: privacyCase.id,
              outcome: form.get('outcome'),
              resolution: String(form.get('resolution') ?? ''),
              expectedVersion: privacyCase.version,
            })
          }
        >
          <Banner tone="info" title={t('Accepted private reviewer case')}>
            {t(
              'This case-only authority ends when the decision is saved, your role changes or the case closes.',
            )}
          </Banner>
          <SelectInput
            id={`privacy-nomination-decision-${privacyCase.id}`}
            name="outcome"
            label={t('Outcome')}
            options={[
              { value: 'approved', label: t('Keep for one year') },
              {
                value: 'partially_approved',
                label: t('Keep and recheck in 90 days'),
              },
              {
                value: 'refused',
                label: t('Give seven-day removal notice'),
              },
            ]}
            required
          />
          <TextAreaInput
            id={`privacy-nomination-resolution-${privacyCase.id}`}
            name="resolution"
            label={t('Reasoned resolution')}
            required
          />
        </ModuleActionForm>
      ))}
    </Card>
  );
}

export function PrivacyOwnControls({
  workspace,
  exitRequests,
  candidates = [],
  actions,
}: {
  workspace: PrivacyWorkspace;
  exitRequests?: readonly ExitRequest[];
  candidates?: readonly PrivacyReviewerCandidate[];
  actions: PrivacyOwnActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <div id="privacy-requests">
      <Card
        title={t('Privacy Requests')}
        description={t(
          'Ask for your permitted records, report protected identity concerns or request manual erasure review. One society is handled at a time.',
        )}
      >
        <details>
          <summary className="min-h-12 cursor-pointer content-center text-brand underline">
            {t('Open Privacy Request')}
          </summary>
          <ModuleActionForm
            action={actions.openCase}
            idempotent
            submitLabel={t('Send Private Request')}
            input={(form, clientRequestId) =>
              privacyCaseInputSchema.parse({
                caseKind: form.get('caseKind'),
                subjectType: form.get('subjectType'),
                reasonCategory:
                  String(form.get('reasonCategory') ?? '') || null,
                narrative: String(form.get('narrative') ?? '') || null,
                scope: {},
                clientRequestId,
              })
            }
          >
            <div className="grid gap-space-3 medium:grid-cols-2">
              <SelectInput
                id={`${id}-kind`}
                name="caseKind"
                label={t('Request type')}
                options={[
                  {
                    value: 'personal_export',
                    label: t('Permitted personal records'),
                  },
                  { value: 'erasure', label: t('Manual erasure review') },
                  {
                    value: 'directory_protection',
                    label: t('Protect Directory identity'),
                  },
                ]}
                required
              />
              <SelectInput
                id={`${id}-subject`}
                name="subjectType"
                label={t('Protected scope')}
                options={[
                  { value: 'identity', label: t('Identity') },
                  { value: 'relationship', label: t('Relationship') },
                  { value: 'vehicle', label: t('Vehicle') },
                  { value: 'all', label: t('All permitted fields') },
                ]}
                required
              />
              <SelectInput
                id={`${id}-reason`}
                name="reasonCategory"
                label={t('Reason category (optional)')}
                options={[
                  { value: '', label: t('No category') },
                  { value: 'privacy', label: t('Privacy') },
                  { value: 'safety', label: t('Safety') },
                  { value: 'accuracy', label: t('Accuracy') },
                  { value: 'account', label: t('Account') },
                  { value: 'other', label: t('Other') },
                ]}
              />
            </div>
            <TextAreaInput
              id={`${id}-narrative`}
              name="narrative"
              label={t('Private details (optional)')}
              helpText={t(
                'Do not enter passwords, codes or identity documents.',
              )}
            />
            <Banner tone="info" title={t('Private review')}>
              {t(
                'A valid Directory protection request is masked while review continues. Opening a request never deletes data or closes an account.',
              )}
            </Banner>
          </ModuleActionForm>
        </details>
        {workspace.cases.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('No private requests.')}
          </p>
        ) : (
          <ul className="grid gap-space-2">
            {workspace.cases.map((privacyCase) => (
              <li
                key={privacyCase.id}
                className="rounded-md border border-rule p-space-4"
              >
                <p className="font-semibold">
                  {privacyCase.case_kind} · {privacyCase.status}
                </p>
                <p className="text-caption text-ink-muted">
                  {privacyCase.opened_at}
                  {privacyCase.close_outcome
                    ? ` · ${privacyCase.close_outcome}`
                    : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
        {workspace.nominations.some(
          (nomination) => nomination.status === 'invited',
        ) ? (
          <div className="grid gap-space-3">
            {workspace.nominations
              .filter((nomination) => nomination.status === 'invited')
              .map((nomination) => (
                <ModuleActionForm
                  key={nomination.id}
                  action={actions.respondNomination}
                  submitLabel={t('Save Nomination Response')}
                  input={(form) =>
                    privacyNominationResponseInputSchema.parse({
                      nominationId: nomination.id,
                      accept: form.get('accept') === 'yes',
                      expectedVersion: nomination.version,
                    })
                  }
                >
                  <SelectInput
                    id={`privacy-nomination-${nomination.id}`}
                    name="accept"
                    label={t('Private reviewer nomination')}
                    options={[
                      { value: 'yes', label: t('Accept for this case') },
                      { value: 'no', label: t('Decline for this case') },
                    ]}
                    required
                  />
                </ModuleActionForm>
              ))}
          </div>
        ) : null}
        {workspace.cases
          .filter(
            (privacyCase) =>
              privacyCase.is_mine &&
              privacyCase.case_kind === 'directory_protection' &&
              privacyCase.status === 'awaiting_nominee',
          )
          .map((privacyCase) => (
            <ModuleActionForm
              key={`nominate-${privacyCase.id}`}
              action={actions.nominateReviewer}
              submitLabel={t('Nominate Private Reviewer')}
              idempotent
              input={(form, clientRequestId) =>
                privacyCaseNominateInputSchema.parse({
                  caseId: privacyCase.id,
                  nomineeMembershipId: form.get('nomineeMembershipId'),
                  clientRequestId,
                })
              }
            >
              <SelectInput
                id={`privacy-nominee-${privacyCase.id}`}
                name="nomineeMembershipId"
                label={t('Eligible committee reviewer')}
                options={candidates
                  .filter(
                    (candidate) =>
                      candidate.user_id !== null &&
                      candidate.roles.includes('committee'),
                  )
                  .map((candidate) => ({
                    value: candidate.membership_id,
                    label: candidate.full_name ?? t('Active committee member'),
                  }))}
                required
              />
            </ModuleActionForm>
          ))}
        {exitRequests?.map((request) =>
          request.membership_id ? (
            <ModuleActionForm
              key={request.id}
              action={actions.saveContactConsent}
              idempotent
              submitLabel={t('Save Contact Consent for This Copy')}
              input={(form, clientRequestId) =>
                contactConsentInputSchema.parse({
                  exitRequestId: request.id,
                  membershipId: request.membership_id,
                  name: form.get('name') === 'on',
                  unit: form.get('unit') === 'on',
                  phone: form.get('phone') === 'on',
                  email: form.get('email') === 'on',
                  active: form.get('active') === 'on',
                  clientRequestId,
                })
              }
            >
              <p className="font-semibold">
                {t('Society-copy contact choice')}
              </p>
              <p className="text-caption text-ink-muted">
                {request.recipient_name} · {request.cutoff_on}
              </p>
              <div className="grid gap-space-2 medium:grid-cols-2">
                {[
                  ['name', t('Name')],
                  ['unit', t('Unit')],
                  ['phone', t('Phone')],
                  ['email', t('Email')],
                ].map(([field, label]) => (
                  <label
                    key={field}
                    className="flex min-h-12 items-center gap-space-2"
                  >
                    <input type="checkbox" name={field} />
                    {label}
                  </label>
                ))}
              </div>
              <label className="flex min-h-12 items-center gap-space-2">
                <input type="checkbox" name="active" />
                {t('Allow the selected contact fields in this copy')}
              </label>
            </ModuleActionForm>
          ) : null,
        )}
      </Card>
    </div>
  );
}

export function StoragePrivacyControls({
  storage,
  holds,
  workspace,
  candidates = [],
  actions,
}: {
  storage: StorageSummary;
  holds: readonly PreservationHold[];
  workspace: PrivacyWorkspace;
  candidates?: readonly PrivacyReviewerCandidate[];
  actions: PrivacyAdminActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Data Cleanup and Preservation')}
        description={t(
          'Warnings never delete, block uploads or expose file names. One hold protects one eligible ordinary record.',
        )}
      >
        {storage.snapshots.length ? (
          <ul className="grid gap-space-2">
            {storage.snapshots.map((snapshot) => (
              <li
                key={`${snapshot.society_id}-${snapshot.category}-${snapshot.bucket}`}
                className="text-body"
              >
                {snapshot.category} · {snapshot.object_count} objects ·{' '}
                {snapshot.size_bytes} bytes
                {snapshot.missing_reference_count
                  ? ` · ${snapshot.missing_reference_count} missing references`
                  : ''}
              </li>
            ))}
          </ul>
        ) : (
          <Banner tone="neutral" title={t('Storage has not been measured')}>
            {t(
              'Unknown is not zero. Wait for the next aggregate reference check.',
            )}
          </Banner>
        )}
        <details>
          <summary className="min-h-12 cursor-pointer content-center text-brand underline">
            {t('Protect One Record')}
          </summary>
          <ModuleActionForm
            action={actions.hold}
            idempotent
            submitLabel={t('Save Preservation Hold')}
            input={(form, clientRequestId) =>
              preservationHoldInputSchema.parse({
                sourceKind: form.get('sourceKind'),
                sourceId: String(form.get('sourceId') ?? ''),
                reason: String(form.get('reason') ?? ''),
                endsOn: String(form.get('endsOn') ?? ''),
                clientRequestId,
              })
            }
          >
            <div className="grid gap-space-3 medium:grid-cols-2">
              <SelectInput
                id={`${id}-source-kind`}
                name="sourceKind"
                label={t('Record type')}
                options={[
                  { value: 'visitor_entry', label: t('Visitor entry') },
                  { value: 'delivery_entry', label: t('Delivery entry') },
                  {
                    value: 'staff_attendance',
                    label: t('Completed staff attendance'),
                  },
                ]}
                required
              />
              <TextInput
                id={`${id}-source-id`}
                name="sourceId"
                label={t('Record ID')}
                required
              />
              <TextInput
                id={`${id}-ends`}
                name="endsOn"
                type="date"
                label={t('Hold until')}
                required
              />
            </div>
            <TextAreaInput
              id={`${id}-reason`}
              name="reason"
              label={t('Hold reason')}
              required
            />
            <p className="text-caption text-ink-muted">
              {t(
                'One record, up to 90 days, one extension and at most 180 cumulative days.',
              )}
            </p>
          </ModuleActionForm>
        </details>
        {holds.length ? (
          <ul className="grid gap-space-2">
            {holds.map((hold) => (
              <li
                key={hold.id}
                className="grid gap-space-2 rounded-md bg-surface-sunken p-space-3 text-body"
              >
                <p>
                  {hold.source_kind} · {hold.starts_on} → {hold.ends_on} ·{' '}
                  {hold.status}
                </p>
                <p className="text-caption text-ink-muted">{hold.reason}</p>
                {hold.status === 'active' && hold.extension_count === 0 ? (
                  <ModuleActionForm
                    action={actions.extendHold}
                    submitLabel={t('Extend This Preservation Hold')}
                    input={(form) =>
                      preservationHoldExtendInputSchema.parse({
                        holdId: hold.id,
                        newEndDate: String(form.get('newEndDate') ?? ''),
                        reason: String(form.get('reason') ?? ''),
                        expectedVersion: hold.version,
                      })
                    }
                  >
                    <TextInput
                      id={`${id}-hold-extension-${hold.id}`}
                      name="newEndDate"
                      type="date"
                      min={hold.ends_on}
                      label={t('New inclusive hold end date')}
                      required
                    />
                    <TextAreaInput
                      id={`${id}-hold-extension-reason-${hold.id}`}
                      name="reason"
                      label={t('Reason for hold extension')}
                      required
                    />
                    <p className="text-caption text-ink-muted">
                      {t(
                        'One extension is allowed, ending at most 180 days from {date}.',
                        { date: hold.starts_on },
                      )}
                    </p>
                  </ModuleActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No preservation holds.')}
          </p>
        )}
      </Card>

      <Card title={t('Private Cases')}>
        {workspace.cases.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('No private cases are assigned to this view.')}
          </p>
        ) : (
          <ul className="grid gap-space-2">
            {workspace.cases.map((privacyCase) => (
              <li
                key={privacyCase.id}
                className="rounded-md border border-rule p-space-3"
              >
                <p className="font-semibold">
                  {privacyCase.case_kind} · {privacyCase.status}
                </p>
                <p className="text-caption text-ink-muted">
                  {privacyCase.narrative
                    ? t('Private narrative is available until case expiry.')
                    : t('Narrative expired or not supplied.')}
                </p>
                <ModuleActionForm
                  action={actions.assignCase}
                  submitLabel={t('Assign Private Reviewer')}
                  input={(form) =>
                    privacyCaseAssignInputSchema.parse({
                      caseId: privacyCase.id,
                      reviewerId: form.get('reviewerId'),
                      expectedVersion: privacyCase.version,
                    })
                  }
                >
                  <SelectInput
                    id={`privacy-reviewer-${privacyCase.id}`}
                    name="reviewerId"
                    label={t('Active reviewer')}
                    options={candidates
                      .filter(
                        (candidate) =>
                          candidate.user_id !== null &&
                          (privacyCase.case_kind === 'directory_protection'
                            ? candidate.roles.includes('admin')
                            : candidate.roles.includes('admin') ||
                              candidate.roles.includes('committee')),
                      )
                      .map((candidate) => ({
                        value: candidate.user_id!,
                        label: candidate.full_name ?? t('Active reviewer'),
                      }))}
                    required
                  />
                </ModuleActionForm>
                {privacyCase.status !== 'closed' &&
                privacyCase.status !== 'resolved' &&
                privacyCase.status !== 'awaiting_nominee' ? (
                  <ModuleActionForm
                    action={actions.decideCase}
                    submitLabel={t('Save Private Case Decision')}
                    input={(form) =>
                      privacyCaseDecisionInputSchema.parse({
                        caseId: privacyCase.id,
                        outcome: form.get('outcome'),
                        resolution: String(form.get('resolution') ?? ''),
                        expectedVersion: privacyCase.version,
                      })
                    }
                  >
                    <SelectInput
                      id={`privacy-outcome-${privacyCase.id}`}
                      name="outcome"
                      label={t('Outcome')}
                      options={
                        privacyCase.case_kind === 'directory_protection'
                          ? [
                              {
                                value: 'approved',
                                label: t('Keep for one year'),
                              },
                              {
                                value: 'partially_approved',
                                label: t('Keep and recheck in 90 days'),
                              },
                              {
                                value: 'refused',
                                label: t('Give seven-day removal notice'),
                              },
                            ]
                          : [
                              { value: 'approved', label: t('Approved') },
                              {
                                value: 'partially_approved',
                                label: t('Partially approved'),
                              },
                              { value: 'refused', label: t('Refused') },
                              { value: 'withdrawn', label: t('Withdrawn') },
                              { value: 'delivered', label: t('Delivered') },
                              { value: 'erased', label: t('Erased') },
                            ]
                      }
                      required
                    />
                    <TextAreaInput
                      id={`privacy-resolution-${privacyCase.id}`}
                      name="resolution"
                      label={t('Reasoned resolution')}
                      required
                    />
                  </ModuleActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}

export function SocietyExitControls({
  requests,
  inventories = {},
  releases = [],
  actions,
}: {
  requests: readonly ExitRequest[];
  inventories?: Readonly<Record<string, readonly ExitInventoryItem[]>>;
  releases?: readonly ExitReleaseSummary[];
  actions: PrivacyAdminActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <Card
      title={t('Society Records and Exit')}
      description={t(
        'The current authorised admin reconfirms identity, cutoff, scope and protected destination. Export never closes or deletes the society.',
      )}
    >
      <ModuleActionForm
        action={actions.saveExit}
        idempotent
        submitLabel={t('Save Society-copy Authority')}
        input={(form, clientRequestId) =>
          exitRequestInputSchema.parse({
            requestId: null,
            recipientName: String(form.get('recipientName') ?? ''),
            destination: String(form.get('destination') ?? ''),
            scope: Object.fromEntries(
              ['books', 'registers', 'documents', 'open_work'].map((key) => [
                key,
                form.get(key) === 'on',
              ]),
            ),
            cutoffOn: String(form.get('cutoffOn') ?? ''),
            authorityReference: String(form.get('authorityReference') ?? ''),
            expectedVersion: null,
            clientRequestId,
          })
        }
      >
        <TextInput
          id={`${id}-recipient`}
          name="recipientName"
          label={t('Named recipient')}
          required
        />
        <TextAreaInput
          id={`${id}-destination`}
          name="destination"
          label={t('Protected destination acknowledgement')}
          required
        />
        <TextInput
          id={`${id}-cutoff`}
          name="cutoffOn"
          type="date"
          label={t('Cutoff date')}
          required
        />
        <TextInput
          id={`${id}-authority`}
          name="authorityReference"
          label={t('Authority reference')}
          required
        />
        <fieldset className="grid gap-space-2">
          <legend className="text-body-strong">{t('Permitted scope')}</legend>
          {['books', 'registers', 'documents', 'open_work'].map((key) => (
            <label
              key={key}
              className="flex min-h-12 items-center gap-space-2 text-body"
            >
              <input type="checkbox" name={key} />
              {t(key)}
            </label>
          ))}
        </fieldset>
        <p className="text-caption text-ink-muted">
          {t(
            'Personal proofs, private cases, entry photos, chats, secrets and ballots stay excluded.',
          )}
        </p>
      </ModuleActionForm>
      {requests.map((request) => (
        <section
          key={request.id}
          className="grid gap-space-3 rounded-md border border-rule p-space-4"
        >
          <p className="text-body">
            {request.recipient_name} · {request.status} · {request.cutoff_on}
          </p>
          {!request.is_custodian ? (
            <ModuleActionForm
              action={actions.replaceCustodian}
              submitLabel={t('Replace Current Custodian Authority')}
              input={(form) =>
                exitCustodianReplaceInputSchema.parse({
                  requestId: request.id,
                  authorityReference: String(
                    form.get('authorityReference') ?? '',
                  ),
                  expectedVersion: request.version,
                  reason: String(form.get('reason') ?? ''),
                })
              }
            >
              <TextInput
                id={`${id}-replacement-authority-${request.id}`}
                name="authorityReference"
                label={t('New identity and authority reference')}
                required
              />
              <TextAreaInput
                id={`${id}-replacement-reason-${request.id}`}
                name="reason"
                label={t('Reason for custodian replacement')}
                required
              />
            </ModuleActionForm>
          ) : null}
          <ModuleActionForm
            action={actions.prepareInventory}
            submitLabel={t('Save Checked Source Inventory')}
            input={(form) =>
              exitInventoryInputSchema.parse({
                requestId: request.id,
                items: JSON.parse(String(form.get('items') ?? '[]')),
              })
            }
          >
            <TextAreaInput
              id={`${id}-inventory-${request.id}`}
              name="items"
              label={t('Checked source items (JSON)')}
              helpText={t(
                'Include source kind/id/version/name, bytes, checksum, state and a reason for missing or excluded items.',
              )}
              required
            />
          </ModuleActionForm>
          <ModuleActionForm
            action={actions.recheckInventory}
            submitLabel={t('Recheck Saved Inventory')}
            input={() => ({
              requestId: request.id,
              checked: (inventories[request.id] ?? []).map((item) => ({
                itemId: item.id,
                sourceVersion: item.source_version,
                checksum: item.checksum ?? '',
                inclusionState: item.inclusion_state,
              })),
            })}
          >
            <p className="text-caption text-ink-muted">
              {(inventories[request.id] ?? []).length
                ? t('{count} saved source item(s) will be rechecked.', {
                    count: (inventories[request.id] ?? []).length,
                  })
                : t('Save the checked source inventory before rechecking.')}
            </p>
          </ModuleActionForm>
          <ModuleActionForm
            action={actions.releaseExit}
            submitLabel={t('Release Seven-day Copy')}
            input={() =>
              exitReleaseInputSchema.parse({
                requestId: request.id,
                destinationConfirmed: true,
              })
            }
          >
            <p className="text-caption text-ink-muted">
              {t(
                'ZIP is not encryption. Verify every bounded part before receipt.',
              )}
            </p>
          </ModuleActionForm>
          {releases
            .filter((release) => release.exit_request_id === request.id)
            .map((release) => (
              <div
                key={release.id}
                className="grid gap-space-3 border-t border-rule pt-space-3"
              >
                <p className="text-caption text-ink-muted">
                  {release.status} · {release.file_count} files · expires{' '}
                  {release.expires_at}
                </p>
                {release.status === 'released' ? (
                  <>
                    <div className="grid gap-space-2">
                      {Array.from(
                        { length: release.part_count },
                        (_, index) => index + 1,
                      ).map((part) => (
                        <a
                          key={part}
                          className="min-h-12 content-center font-semibold text-brand underline"
                          href={`/api/privacy/download?releaseId=${release.id}&part=${part}`}
                        >
                          {t('Download verified part {part}', { part })}
                        </a>
                      ))}
                    </div>
                    <details>
                      <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                        {t('View Manifest Checksums')}
                      </summary>
                      <ul className="grid gap-space-2 text-caption text-ink-muted">
                        {release.manifest.map((item) => (
                          <li key={item.itemId}>
                            {item.itemId} · {item.checksum} ·{' '}
                            {item.byteCount ?? '0'} bytes
                          </li>
                        ))}
                      </ul>
                    </details>
                    <ModuleActionForm
                      action={actions.revokeRelease}
                      submitLabel={t('Revoke Private Release')}
                      input={(form) =>
                        exitReleaseRevokeInputSchema.parse({
                          releaseId: release.id,
                          reason: String(form.get('reason') ?? ''),
                        })
                      }
                    >
                      <TextInput
                        id={`${id}-revoke-${release.id}`}
                        name="reason"
                        label={t('Reason for revocation')}
                        required
                      />
                    </ModuleActionForm>
                  </>
                ) : null}
                {!release.has_receipt ? (
                  <ModuleActionForm
                    action={actions.recordReceipt}
                    submitLabel={t('Record Offline Receipt')}
                    input={(form) =>
                      exitReceiptInputSchema.parse({
                        releaseId: release.id,
                        outcome: form.get('outcome'),
                        checksumMatches: Number(
                          form.get('checksumMatches') ?? 0,
                        ),
                        acknowledgement: String(
                          form.get('acknowledgement') ?? '',
                        ),
                      })
                    }
                  >
                    <div className="grid gap-space-3 medium:grid-cols-2">
                      <SelectInput
                        id={`${id}-receipt-outcome-${release.id}`}
                        name="outcome"
                        label={t('Verification outcome')}
                        options={[
                          { value: 'verified', label: t('Verified') },
                          { value: 'failed', label: t('Failed') },
                        ]}
                        required
                      />
                      <TextInput
                        id={`${id}-receipt-checksums-${release.id}`}
                        name="checksumMatches"
                        type="number"
                        min={0}
                        label={t('Checksums matched')}
                        required
                      />
                    </div>
                    <TextAreaInput
                      id={`${id}-receipt-ack-${release.id}`}
                      name="acknowledgement"
                      label={t('Offline acknowledgement')}
                      required
                    />
                  </ModuleActionForm>
                ) : (
                  <p className="text-caption text-ink-muted">
                    {t('Offline receipt recorded.')}
                  </p>
                )}
              </div>
            ))}
        </section>
      ))}
      <ModuleActionForm
        action={actions.drill}
        submitLabel={t('Record Synthetic Drill')}
        input={(form) => ({
          triggerKind: form.get('triggerKind'),
          syntheticItemCount: Number(form.get('syntheticItemCount') ?? 0),
          syntheticOriginalBytes: Number(
            form.get('syntheticOriginalBytes') ?? 0,
          ),
          syntheticSavedBytes: Number(form.get('syntheticSavedBytes') ?? 0),
          outcome: form.get('outcome'),
          discrepancy: String(form.get('discrepancy') ?? '') || null,
        })}
      >
        <div className="grid gap-space-3 medium:grid-cols-2">
          <SelectInput
            id={`${id}-drill-kind`}
            name="triggerKind"
            label={t('Drill trigger')}
            options={[
              { value: 'quarterly', label: t('Quarterly') },
              { value: 'monthly_reference', label: t('Monthly reference') },
              { value: 'custodian_change', label: t('Custodian change') },
            ]}
            required
          />
          <TextInput
            id={`${id}-items`}
            name="syntheticItemCount"
            type="number"
            min={1}
            label={t('Synthetic item count')}
            required
          />
          <TextInput
            id={`${id}-original-bytes`}
            name="syntheticOriginalBytes"
            type="number"
            min={1}
            label={t('Synthetic original image bytes')}
            required
          />
          <TextInput
            id={`${id}-saved-bytes`}
            name="syntheticSavedBytes"
            type="number"
            min={0}
            label={t('Synthetic image bytes saved')}
            required
          />
          <SelectInput
            id={`${id}-outcome`}
            name="outcome"
            label={t('Outcome')}
            options={[
              { value: 'passed', label: t('Passed') },
              { value: 'failed', label: t('Failed') },
            ]}
            required
          />
        </div>
        <TextAreaInput
          id={`${id}-discrepancy`}
          name="discrepancy"
          label={t('Discrepancy (optional)')}
        />
      </ModuleActionForm>
    </Card>
  );
}
