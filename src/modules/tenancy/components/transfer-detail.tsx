// Present privacy-scoped case stages, decisions, dues, handovers and certificates.
'use client';

import {
  advanceTransferCaseAction,
  approveClearanceHandoverAction,
  consentClearanceHandoverAction,
} from '@/app/(resident)/tenancy/actions';
import { Banner } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { UnitHandoverSummary } from '@/modules/structure/components/unit-handover-summary';
import { UnitHandoversPanel } from '@/modules/structure/components/unit-handovers';
import type { UnitHandoverWorkspace } from '@/modules/structure/schemas/handover-validation';
import type { TenancyWorkspace } from '@/modules/tenancy/schemas/moves/validation';
import type {
  TransitionFollowup,
  TransitionReview,
} from '@/modules/tenancy/schemas/moves/transition-validation';
import {
  advanceTransferCaseInputSchema,
  clearanceConsentInputSchema,
  clearanceHandoverActionInputSchema,
  transferStageSchema,
  type ClearanceDues,
  type OwnershipComparison as OwnershipComparisonValue,
  type TransferCaseDetail,
} from '@/modules/tenancy/schemas/transfers/validation';
import {
  CERTIFICATE_KIND_LABELS,
  TRANSFER_DECISION_LABELS,
  TRANSFER_STAGE_LABELS,
} from '@/modules/tenancy/server/transfers/presentation';
import { useTenancyPresentation } from './presentation';
import {
  CaseEditForm,
  CertificateForm,
  CloseCaseForm,
  DecisionForm,
  HandoverDraftForm,
  SupersedeForm,
} from './transfer-case-forms';
import {
  ClearanceAgreementUpload,
  TransferDocumentLink,
} from './transfer-files';
import { OwnershipComparison } from './ownership-comparison';
import { TransitionReview as TransitionReviewPanel } from './transition-review';

export function ClearanceDuesPanel({
  dues,
  timezone,
}: {
  dues: ClearanceDues | null;
  timezone: string;
}) {
  const { t, time, balance } = useTenancyPresentation();
  if (!dues) return null;
  if (dues.status === 'not_checked') {
    return (
      <Banner title={t('Dues: Not Checked')} tone="warning">
        {t(
          'Billing is disabled. This is not a clearance or a zero balance. The certificate will say dues were not checked.',
        )}
      </Banner>
    );
  }
  return (
    <Banner
      title={t(dues.status === 'owed' ? 'Dues Outstanding' : 'No Dues')}
      tone={dues.status === 'owed' ? 'danger' : 'success'}
    >
      <p>
        {t('Authoritative total: {amount}.', {
          amount: balance(dues.total_paise ?? '0'),
        })}
      </p>
      <p>
        {t('Checked: {date}.', {
          date: time(dues.checked_at!, timezone),
        })}
      </p>
      {dues.bills.length ? (
        <ul className="list-disc pl-space-5">
          {dues.bills.map((bill) => (
            <li key={bill.bill_id}>
              {bill.number}: {balance(bill.outstanding_paise)}
            </li>
          ))}
        </ul>
      ) : null}
    </Banner>
  );
}

export function TransferCaseView({
  detail,
  dues,
  workspace,
  mode,
  baseHref,
  unitHandovers,
  ownershipComparison,
  transitionReview,
  transitionFollowups = [],
}: {
  detail: TransferCaseDetail;
  dues: ClearanceDues | null;
  workspace: TenancyWorkspace;
  mode: 'admin' | 'committee' | 'own';
  baseHref: string;
  unitHandovers?: UnitHandoverWorkspace;
  ownershipComparison?: OwnershipComparisonValue;
  transitionReview?: TransitionReview;
  transitionFollowups?: TransitionFollowup[];
}) {
  const { t, date } = useTenancyPresentation();
  const activeParties = detail.parties.filter((party) => party.active);
  const editable = mode === 'admin' && workspace.can_write;
  const nextStages: Record<string, string> = {
    received: 'documents_checked',
    documents_checked:
      detail.case.transfer_record_mode === 'record_only'
        ? 'dues_settled'
        : 'committee_decision',
    committee_decision: 'dues_settled',
    dues_settled: 'completed',
  };
  const next = nextStages[detail.case.stage];
  return (
    <section className="grid min-w-0 gap-space-5">
      <a className="min-h-12 text-brand underline" href={baseHref}>
        {t('Back to Transfer Cases')}
      </a>
      <header>
        <h1 className="text-title font-semibold">{t('Transfer Case')}</h1>
        <p className="text-body text-ink-muted">
          {t(TRANSFER_STAGE_LABELS[detail.case.stage])} ·{' '}
          {t('{count} days elapsed', {
            count: Math.max(
              0,
              Math.floor(
                (Date.parse(`${workspace.today}T00:00:00Z`) -
                  Date.parse(`${detail.case.received_on}T00:00:00Z`)) /
                  86_400_000,
              ),
            ),
          })}
        </p>
      </header>
      {ownershipComparison ? (
        <OwnershipComparison
          canWrite={editable}
          comparison={ownershipComparison}
          detail={detail}
        />
      ) : null}
      {transitionReview ? (
        <TransitionReviewPanel
          caseId={detail.case.id}
          followups={transitionFollowups}
          moveId={null}
          review={transitionReview}
        />
      ) : null}
      <Card title={t('Stage Tracker')}>
        <ol className="grid gap-space-2">
          {transferStageSchema.options
            .filter((stage) => stage !== 'rejected' && stage !== 'withdrawn')
            .map((stage) => (
              <li
                className={`rounded-md border p-space-3 ${detail.case.stage === stage ? 'border-brand bg-brand-tint' : 'border-rule'}`}
                key={stage}
              >
                {t(TRANSFER_STAGE_LABELS[stage])}
              </li>
            ))}
        </ol>
        {detail.case.closing_reason ? (
          <p className="text-body">
            {t('Closing reason')}: {detail.case.closing_reason}
          </p>
        ) : null}
        {editable && next ? (
          <ModuleActionForm
            action={advanceTransferCaseAction}
            confirmMessage={t(
              next === 'completed'
                ? 'Complete this transfer case? If a linked unit handover is open, confirming records Complete anyway in the audit log.'
                : 'Advance this transfer case to the next stage? The current authoritative dues are checked where required.',
            )}
            confirmVariant={next === 'completed' ? 'destructive' : 'primary'}
            submitLabel={t('Advance to {stage}', {
              stage: t(
                TRANSFER_STAGE_LABELS[
                  next as keyof typeof TRANSFER_STAGE_LABELS
                ],
              ),
            })}
            input={() =>
              advanceTransferCaseInputSchema.parse({
                caseId: detail.case.id,
                expectedVersion: detail.case.version,
                nextStage: next,
                reason: null,
                overrideOpenHandover: next === 'completed',
              })
            }
          >
            <p className="text-caption text-ink-muted">
              {t(
                'Each stage moves forward only. Dues are checked again before dues-settled and completion.',
              )}
            </p>
          </ModuleActionForm>
        ) : null}
      </Card>
      {editable &&
      ['received', 'documents_checked'].includes(detail.case.stage) ? (
        <CaseEditForm detail={detail} workspace={workspace} />
      ) : null}
      {editable &&
      !['completed', 'rejected', 'withdrawn'].includes(detail.case.stage) ? (
        <Card title={t('Close Case')}>
          <p className="text-caption text-ink-muted">
            {t('Closing preserves the case and history. A reason is required.')}
          </p>
          <CloseCaseForm detail={detail} />
        </Card>
      ) : null}
      <Card title={t('Parties')}>
        {activeParties.map((party) => (
          <p className="text-body" key={party.id}>
            <strong>{t(party.role === 'seller' ? 'Seller' : 'Buyer')}:</strong>{' '}
            {party.name}
            {mode === 'admin' && (party.phone || party.email)
              ? ` · ${party.phone ?? ''} ${party.email ?? ''}`
              : ''}
          </p>
        ))}
      </Card>
      <ClearanceDuesPanel dues={dues} timezone={workspace.timezone} />
      <Card
        title={t(
          detail.case.transfer_record_mode === 'record_only'
            ? 'Society Process'
            : 'Committee Decision',
        )}
      >
        {detail.case.transfer_record_mode === 'record_only' ? (
          <Banner tone="neutral">
            {t(
              'Record-only mode omits only the committee step. It still keeps party, dues, document and handover checks.',
            )}
          </Banner>
        ) : null}
        {detail.decision ? (
          <div className="grid gap-space-2">
            <p className="text-body-strong">
              {t(TRANSFER_DECISION_LABELS[detail.decision.decision])}
            </p>
            <p className="text-body">
              {detail.decision.resolution_reference} ·{' '}
              {date(detail.decision.resolution_date)}
            </p>
            {detail.decision.conditions.map((condition, index) => (
              <p className="text-body" key={index}>
                {condition.done ? '✓' : '○'} {condition.text} —{' '}
                {condition.responsible}
                {condition.follow_up_on
                  ? ` · ${date(condition.follow_up_on)}`
                  : ''}
              </p>
            ))}
          </div>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No committee decision recorded.')}
          </p>
        )}
        {editable && detail.case.transfer_record_mode === 'formal' ? (
          <DecisionForm detail={detail} />
        ) : null}
      </Card>
      <Card title={t('Conditional Handovers')}>
        {dues?.status === 'owed' ? (
          <p className="text-body">
            {t(
              'A handover does not pay, waive or erase money owed. The current dues check is authoritative.',
            )}
          </p>
        ) : null}
        {detail.handovers.map((handover) => (
          <div
            className="mt-space-3 grid gap-space-3 rounded-md border border-rule p-space-3"
            key={handover.id}
          >
            <p className="text-body-strong">
              {t(handover.status)} · {t(handover.basis)} ·{' '}
              {t(handover.evidence_mode)}
            </p>
            <p className="text-caption text-ink-muted">
              {handover.approval_reference ?? t('Draft; not approved')}
            </p>
            {editable && handover.status === 'draft' ? (
              <>
                {handover.evidence_mode !== 'admin_note'
                  ? activeParties.map((party) => (
                      <ClearanceAgreementUpload
                        coveredMembershipId={party.membership_id}
                        coveredTransferPartyId={
                          party.membership_id ? null : party.id
                        }
                        handover={handover}
                        key={party.id}
                      />
                    ))
                  : null}
                <ModuleActionForm
                  action={approveClearanceHandoverAction}
                  confirmMessage={t(
                    'Approve this conditional handover? Current dues and evidence are rechecked, and unit money remains unpaid.',
                  )}
                  confirmVariant="primary"
                  submitLabel={t('Approve Handover')}
                  input={() =>
                    clearanceHandoverActionInputSchema.parse({
                      handoverId: handover.id,
                      expectedVersion: handover.version,
                      approvalReference: `${detail.case.id.slice(0, 8)}-HANDOVER`,
                    })
                  }
                >
                  <p className="text-caption text-ink-muted">
                    {t(
                      'The application blocks approval until current dues and configured evidence pass.',
                    )}
                  </p>
                </ModuleActionForm>
              </>
            ) : null}
            {mode === 'own' && handover.status === 'draft' ? (
              <ModuleActionForm
                action={consentClearanceHandoverAction}
                submitLabel={t('Consent to Handover')}
                input={() =>
                  clearanceConsentInputSchema.parse({
                    handoverId: handover.id,
                    expectedVersion: handover.version,
                  })
                }
              >
                <p className="text-caption text-ink-muted">
                  {t('This confirms the exact displayed handover version.')}
                </p>
              </ModuleActionForm>
            ) : null}
          </div>
        ))}
        {editable && dues?.status === 'owed' ? (
          <HandoverDraftForm detail={detail} />
        ) : null}
        {mode !== 'committee'
          ? detail.files.map((file) => (
              <TransferDocumentLink
                key={file.id}
                label={t('Signed Agreement')}
                path={file.path}
              />
            ))
          : null}
      </Card>
      {unitHandovers ? (
        mode === 'own' ? (
          <UnitHandoverSummary workspace={unitHandovers} />
        ) : (
          <UnitHandoversPanel
            unitId={detail.case.unit_id}
            workspace={unitHandovers}
            startContext={{
              eventType: 'owner_transfer',
              transferCaseId: detail.case.id,
            }}
          />
        )
      ) : null}
      <Card title={t('Numbered Certificates')}>
        {detail.certificates.length ? (
          detail.certificates.map((certificate) => (
            <div
              className="grid gap-space-2 border-b border-rule pb-space-3"
              key={certificate.id}
            >
              <p className="text-body-strong">
                {certificate.number} ·{' '}
                {t(CERTIFICATE_KIND_LABELS[certificate.kind])}
              </p>
              <p className="text-caption text-ink-muted">
                {date(certificate.issued_at.slice(0, 10))}
                {certificate.superseded_by ? t(' · Superseded') : ''}
              </p>
              {certificate.path && mode !== 'committee' ? (
                <TransferDocumentLink
                  label={certificate.number}
                  path={certificate.path}
                />
              ) : null}
            </div>
          ))
        ) : (
          <p className="text-body text-ink-muted">
            {t('No numbered certificate has been issued.')}
          </p>
        )}
        {editable && detail.case.stage === 'completed' ? (
          <>
            <CertificateForm detail={detail} />
            <SupersedeForm detail={detail} />
          </>
        ) : null}
      </Card>
      {detail.revisions.length ? (
        <Card title={t('Edit History')}>
          {detail.revisions.map((revision) => (
            <p className="text-caption text-ink-muted" key={revision.id}>
              {revision.action} · {revision.changed_fields.join(', ')}
              {revision.reason ? ` · ${revision.reason}` : ''}
            </p>
          ))}
        </Card>
      ) : null}
    </section>
  );
}
