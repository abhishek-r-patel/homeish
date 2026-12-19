// Present role-scoped schedules, private move history and truthful access-changing decisions.
'use client';
import { StatusChip } from '@/components/ui/data-display';
import { Banner } from '@/components/ui/feedback';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { UnitHandoverSummary } from '@/modules/structure/components/unit-handover-summary';
import { UnitHandoversPanel } from '@/modules/structure/components/unit-handovers';
import type { UnitHandoverWorkspace } from '@/modules/structure/schemas/handover-validation';
import {
  type TenancyMoveDetail,
  TenancyMoveProgress,
  type TenancyWorkspace,
} from '@/modules/tenancy/schemas/moves/validation';
import type {
  ClearanceHandover,
  ClearanceHandoverDetail,
} from '@/modules/tenancy/schemas/transfers/validation';
import type {
  TransitionFollowup,
  TransitionRenewal,
  TransitionReview,
} from '@/modules/tenancy/schemas/moves/transition-validation';
import {
  TENANCY_DOCUMENT_LABELS,
  TENANCY_EVENT_LABELS,
  TENANCY_KIND_LABELS,
  isTenancyOpen,
  tenancyProofsReady,
} from '@/modules/tenancy/server/moves/presentation';
import { DEFAULT_TENANCY_ACTIONS, type TenancyActions } from './action-config';
import { TenancyDecisionControl } from './decision-control';
import { TenancyDocumentLink, TenancyProofUpload } from './documents';
import { TenancyMetadataControls } from './metadata';
import { MoveClearancePanel } from './move-clearance';
import { LeaseRenewal } from './lease-renewal';
import { TenancyMoveOverview } from './move-overview';
import { TransitionReview as TransitionReviewPanel } from './transition-review';
import { useTenancyPresentation } from './presentation';
import type { TenancyAudience } from './route-state';

function TenancyDues({
  detail,
  timezone,
}: {
  detail: TenancyMoveDetail;
  timezone: string;
}) {
  const { t, time, balance } = useTenancyPresentation();
  const dues = detail.dues;
  if (!dues) return null;
  if (dues.status === 'not_checked')
    return (
      <Banner tone="warning" title={t('Dues: Not Checked')}>
        {t(
          'Billing is disabled. This is not a zero balance or a clearance certificate. The NOC will explicitly record that dues were not checked.',
        )}
      </Banner>
    );
  return (
    <Banner
      tone={dues.status === 'pending' ? 'danger' : 'success'}
      title={t(
        dues.status === 'pending'
          ? 'Dues Outstanding'
          : 'Dues Cleared at Last Check',
      )}
    >
      <p>
        {t('Authoritative household balance: {amount}.', {
          amount: balance(dues.balance_paise),
        })}
      </p>
      <p>
        {t('Checked: {date}. Completion and NOC issue recheck the balance.', {
          date: time(dues.checked_at, timezone),
        })}
      </p>
      {dues.status === 'pending' ? (
        <p>
          {t(
            'Positive dues block completion and certificate issue unless a current conditional handover is approved. Dues are checked again.',
          )}
        </p>
      ) : null}
    </Banner>
  );
}

export function TenancyMoveView({
  detail,
  progress,
  workspace,
  audience,
  baseHref,
  actions = DEFAULT_TENANCY_ACTIONS,
  backHref,
  fileRequest,
  certificateAction,
  handovers = [],
  handoverDetails = [],
  unitHandovers,
  transitionReview,
  transitionFollowups = [],
  renewalOccupancyId,
  renewals = [],
}: {
  detail: TenancyMoveDetail;
  progress: TenancyMoveProgress;
  workspace: TenancyWorkspace;
  audience: Exclude<TenancyAudience, 'guard'>;
  baseHref: string;
  actions?: TenancyActions;
  backHref?: string;
  fileRequest?: typeof fetch;
  certificateAction?: ModuleFormAction;
  handovers?: ClearanceHandover[];
  handoverDetails?: ClearanceHandoverDetail[];
  unitHandovers?: UnitHandoverWorkspace;
  transitionReview?: TransitionReview;
  transitionFollowups?: TransitionFollowup[];
  renewalOccupancyId?: string;
  renewals?: TransitionRenewal[];
}) {
  const { t, date, time } = useTenancyPresentation();
  const move = detail.move;
  const open = isTenancyOpen(move.status);
  const proofsReady = tenancyProofsReady(detail);
  const canManage = audience === 'management' && detail.can_manage;
  const canWrite = workspace.can_write;
  const consentReady = move.kind === 'move_out' || detail.owner_consent_valid;
  const noc = detail.documents.find((document) => document.kind === 'noc');
  const positiveDues = detail.dues?.status === 'pending';
  const hasApprovedHandover = handovers.some(
    (handover) => handover.status === 'approved',
  );
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <a
        className="inline-flex min-h-12 w-fit items-center text-brand underline"
        href={backHref ?? baseHref}
      >
        {t('Back to Moving Schedule')}
      </a>
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">
          {t(TENANCY_KIND_LABELS[move.kind])}: {workspace.unit_label}{' '}
          {move.unit_number}
        </h1>
        <div>
          <StatusChip status={`tenancy.${move.status}`} />
        </div>
      </header>
      {!canWrite ? (
        <Banner tone="warning">
          {t(
            'This society is read-only. Private history remains available to permitted members; no changes can be saved.',
          )}
        </Banner>
      ) : null}
      <TenancyMoveOverview
        detail={detail}
        progress={progress}
        workspace={workspace}
      />
      {transitionReview ? (
        <TransitionReviewPanel
          caseId={null}
          followups={transitionFollowups}
          moveId={move.id}
          review={transitionReview}
        />
      ) : null}
      {move.kind === 'move_in' &&
      move.status === 'completed' &&
      renewalOccupancyId ? (
        <LeaseRenewal
          audience={audience}
          canWrite={workspace.can_write}
          detail={detail}
          occupancyId={renewalOccupancyId}
          renewals={renewals}
          request={fileRequest}
          today={workspace.today}
        />
      ) : null}
      {move.status === 'approved' ? (
        <Banner tone="info" title={t('Scheduled, Not Completed')}>
          {t(
            'Approval has not changed tenant access. An administrator must confirm the actual move during the approved window.',
          )}
        </Banner>
      ) : move.status === 'completed' ? (
        <Banner tone="success" title={t('Actual Move Completed')}>
          {t(
            move.kind === 'move_in'
              ? 'Core tenant occupancy was activated when this move was completed.'
              : 'Core tenant occupancy was ended when this move was completed.',
          )}
        </Banner>
      ) : null}
      {move.kind === 'move_in' ? (
        <Card title={t('Owner Consent')}>
          <p className="text-body">
            {t(
              detail.owner_consent_valid
                ? 'Consent from an active owner is recorded.'
                : move.status === 'completed'
                  ? 'The move was completed with the required owner consent. Current ownership may have changed.'
                  : 'One active owner must consent after all required proofs are attached. An administrator cannot bypass this.',
            )}
          </p>
          {open && canWrite && detail.can_consent && proofsReady ? (
            <div className="mt-space-3">
              <TenancyDecisionControl
                detail={detail}
                decision="consent"
                action={actions.consent}
              />
            </div>
          ) : null}
          {open && !proofsReady ? (
            <p className="mt-space-2 text-caption text-ink-muted">
              {t('Attach all required proofs before requesting consent.')}
            </p>
          ) : null}
        </Card>
      ) : null}
      <TenancyDues detail={detail} timezone={workspace.timezone} />
      <MoveClearancePanel
        canManage={canManage}
        detail={detail}
        handovers={handovers}
        handoverDetails={handoverDetails}
        issueAction={certificateAction}
        workspace={workspace}
      />
      {unitHandovers ? (
        audience === 'resident' ? (
          <UnitHandoverSummary workspace={unitHandovers} />
        ) : (
          <UnitHandoversPanel
            unitId={move.unit_id}
            workspace={unitHandovers}
            startContext={{
              eventType:
                move.kind === 'move_in' ? 'tenant_move_in' : 'tenant_move_out',
              moveId: move.id,
            }}
          />
        )
      ) : null}
      {move.kind === 'move_in' &&
      (progress.agreement.type || progress.verification_tracking_enabled) ? (
        <Card title={t('Verification and Agreement Metadata')}>
          <dl className="grid gap-space-3 text-body">
            <div>
              <dt className="text-caption text-ink-muted">
                {t('Agreement Type')}
              </dt>
              <dd>
                {progress.agreement.type
                  ? t(progress.agreement.type.replaceAll('_', ' '))
                  : t('Not recorded')}
              </dd>
            </div>
            <div>
              <dt className="text-caption text-ink-muted">
                {t('Agreement Start')}
              </dt>
              <dd>
                {progress.agreement.starts_on
                  ? date(progress.agreement.starts_on)
                  : t('Not recorded')}
              </dd>
            </div>
            {progress.verification_tracking_enabled ? (
              <>
                <div>
                  <dt className="text-caption text-ink-muted">
                    {t('Verification Status')}
                  </dt>
                  <dd>
                    {progress.verification.status
                      ? t(progress.verification.status)
                      : t('Not recorded')}
                  </dd>
                </div>
                <div>
                  <dt className="text-caption text-ink-muted">
                    {t('Verification Date')}
                  </dt>
                  <dd>
                    {progress.verification.checked_on
                      ? date(progress.verification.checked_on)
                      : t('Not recorded')}
                  </dd>
                </div>
                <div>
                  <dt className="text-caption text-ink-muted">
                    {t('Verification Reference')}
                  </dt>
                  <dd>
                    {progress.verification.reference ?? t('Not recorded')}
                  </dd>
                </div>
              </>
            ) : null}
          </dl>
          <p className="mt-space-3 text-caption text-ink-muted">
            {t(
              'This metadata is not a legal-compliance decision. No government ID copy is stored here.',
            )}
          </p>
          {canManage && canWrite ? (
            <div className="mt-space-4 border-t border-rule pt-space-4">
              <TenancyMetadataControls detail={detail} progress={progress} />
            </div>
          ) : null}
        </Card>
      ) : null}
      <Card
        title={t('Private Documents')}
        description={t(
          'Only the tenant, active household owners and administrators can access these files. Never upload Aadhaar or other government ID copies.',
        )}
      >
        <div className="grid min-w-0 gap-space-4">
          <p className="text-caption text-ink-muted">
            {t(
              'Files and NOCs are retained for one year after move-out, or 30 days after rejection or cancellation. Expired files are not available.',
            )}
          </p>
          {detail.documents.length ? (
            detail.documents.map((document) => (
              <div
                key={document.id}
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
              >
                <p className="text-body-strong">
                  {t(TENANCY_DOCUMENT_LABELS[document.kind])}
                </p>
                <p className="text-caption text-ink-muted">
                  {t('Attached {date}', {
                    date: time(document.created_at, workspace.timezone),
                  })}
                </p>
                <TenancyDocumentLink
                  request={fileRequest}
                  path={document.path}
                  label={t(TENANCY_DOCUMENT_LABELS[document.kind])}
                />
              </div>
            ))
          ) : (
            <p className="text-body text-ink-muted">
              {t('No retained documents are attached.')}
            </p>
          )}
          {move.kind === 'move_in' && open && canWrite ? (
            <>
              {!detail.documents.some(
                (document) => document.kind === 'rental_agreement',
              ) ? (
                <TenancyProofUpload
                  detail={detail}
                  kind="rental_agreement"
                  action={actions.attach}
                  request={fileRequest}
                />
              ) : null}
              {detail.police_verification_required &&
              !detail.documents.some(
                (document) => document.kind === 'police_verification',
              ) ? (
                <TenancyProofUpload
                  detail={detail}
                  kind="police_verification"
                  action={actions.attach}
                  request={fileRequest}
                />
              ) : null}
              {!detail.police_verification_required ? (
                <p className="text-caption text-ink-muted">
                  {t(
                    'Police-verification proof is not required by this society.',
                  )}
                </p>
              ) : null}
            </>
          ) : null}
          {canManage &&
          canWrite &&
          move.kind === 'move_out' &&
          move.status === 'completed' &&
          !noc ? (
            <>
              <p className="text-body">
                {t(
                  'An administrator can issue the approved move-out NOC. The file records dues status at issue; current dues are checked again.',
                )}
              </p>
              <p className="text-caption text-ink-muted">
                {t(
                  'Use the numbered certificate control above. Positive dues may use a fully approved conditional handover; current dues are checked again.',
                )}
              </p>
            </>
          ) : null}
        </div>
      </Card>
      {canWrite && open ? (
        <Card title={t('Next Actions')}>
          <div className="grid gap-space-3">
            {canManage &&
            ['awaiting_consent', 'pending_review'].includes(move.status) &&
            proofsReady &&
            consentReady ? (
              <TenancyDecisionControl
                detail={detail}
                decision="approved"
                action={actions.decide}
              />
            ) : null}
            {canManage &&
            move.status === 'approved' &&
            proofsReady &&
            consentReady &&
            (!positiveDues || hasApprovedHandover) ? (
              <TenancyDecisionControl
                detail={detail}
                decision="complete"
                action={actions.complete}
              />
            ) : null}
            {canManage &&
            move.status === 'approved' &&
            positiveDues &&
            !hasApprovedHandover ? (
              <p className="text-body text-danger">
                {t(
                  'Clear the positive balance or approve the required conditional handover before confirming actual completion.',
                )}
              </p>
            ) : null}
            {canManage && move.kind === 'move_in' && !consentReady ? (
              <p className="text-body">
                {t(
                  'Waiting for valid consent from an active owner. If recorded consent is no longer valid, cancel this request and create a new one; there is no bypass.',
                )}
              </p>
            ) : null}
            {canManage && !proofsReady ? (
              <p className="text-body">
                {t(
                  'Required proofs must be attached before scheduling or completion.',
                )}
              </p>
            ) : null}
            {canManage ? (
              <TenancyDecisionControl
                detail={detail}
                decision="rejected"
                action={actions.decide}
              />
            ) : null}
            {detail.can_cancel ? (
              <TenancyDecisionControl
                detail={detail}
                decision="cancelled"
                action={actions.decide}
              />
            ) : null}
            {!canManage && !detail.can_cancel ? (
              <p className="text-body text-ink-muted">
                {t(
                  'An administrator reviews the schedule and confirms actual completion.',
                )}
              </p>
            ) : null}
          </div>
        </Card>
      ) : null}
      <Card
        title={t('Request Timeline')}
        description={t(
          'History is preserved. Approval and actual completion are separate events.',
        )}
      >
        <ol className="grid min-w-0 gap-space-4">
          {detail.events.map((event) => (
            <li
              key={event.id}
              className="grid gap-space-1 border-b border-rule pb-space-3"
            >
              <p className="text-body-strong">
                {t(TENANCY_EVENT_LABELS[event.action])}
              </p>
              <p className="text-caption text-ink-muted">
                {event.actor_name}, {time(event.created_at, workspace.timezone)}
              </p>
              {event.reason ? (
                <p className="whitespace-pre-wrap text-body">{event.reason}</p>
              ) : null}
            </li>
          ))}
        </ol>
      </Card>
      <p className="text-caption text-ink-muted">
        {t('NOCs and other generated documents remain in English.')}
      </p>
    </section>
  );
}
