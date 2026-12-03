// Show move request facts and progress without mixing in access-changing controls.
'use client';

import { Card } from '@/components/ui/record-display';
import type {
  TenancyMoveDetail,
  TenancyMoveProgress,
  TenancyWorkspace,
} from '@/modules/tenancy/schemas/moves/validation';
import { useTenancyPresentation } from './presentation';

export function TenancyMoveOverview({
  detail,
  progress,
  workspace,
}: {
  detail: TenancyMoveDetail;
  progress: TenancyMoveProgress;
  workspace: TenancyWorkspace;
}) {
  const { t, date, time } = useTenancyPresentation();
  const move = detail.move;
  const noc = detail.documents.find((document) => document.kind === 'noc');
  return (
    <>
      <Card title={t('Request details')}>
        <dl className="grid min-w-0 gap-space-3 text-body">
          <div>
            <dt className="text-caption text-ink-muted">{t('Tenant')}</dt>
            <dd>{detail.tenant_name}</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">
              {t('Moving window')}
            </dt>
            <dd>
              {t('{start} to {end}', {
                start: time(move.starts_at, workspace.timezone),
                end: time(move.ends_at, workspace.timezone),
              })}
            </dd>
          </div>
          {move.kind === 'move_in' ? (
            <>
              <div>
                <dt className="text-caption text-ink-muted">
                  {t('Rental agreement expiry')}
                </dt>
                <dd>
                  {detail.agreement_expires_on
                    ? date(detail.agreement_expires_on)
                    : t('Not recorded')}
                </dd>
              </div>
              <div>
                <dt className="text-caption text-ink-muted">
                  {t('Police-verification proof')}
                </dt>
                <dd>
                  {t(
                    detail.documents.some(
                      (document) => document.kind === 'police_verification',
                    )
                      ? 'Proof attached'
                      : detail.police_verification_required
                        ? 'Required for this request; no retained proof is available.'
                        : 'Not required for this request',
                  )}
                </dd>
              </div>
            </>
          ) : (
            <div>
              <dt className="text-caption text-ink-muted">
                {t('Move-out NOC')}
              </dt>
              <dd>
                {t(
                  noc
                    ? 'Available in private documents'
                    : detail.events.some(
                          (event) => event.action === 'noc_issued',
                        )
                      ? 'Issued; file no longer available'
                      : 'No NOC available',
                )}
              </dd>
            </div>
          )}
          {detail.amenity_booking_id ? (
            <div>
              <dt className="text-caption text-ink-muted">{t('Amenity')}</dt>
              <dd>
                {t(
                  'An existing confirmed booking is linked. This request does not reserve an amenity.',
                )}
              </dd>
            </div>
          ) : null}
          {detail.completed_at ? (
            <div>
              <dt className="text-caption text-ink-muted">
                {t('Actual completion')}
              </dt>
              <dd>{time(detail.completed_at, workspace.timezone)}</dd>
            </div>
          ) : null}
        </dl>
        <p className="mt-space-4 text-caption text-ink-muted">
          {t(
            'No move fee or deposit. Core household and financial history is preserved.',
          )}
        </p>
      </Card>
      <Card title={t('Move progress')}>
        <ol className="grid gap-space-3">
          {progress.steps.map((step) => (
            <li
              key={step.key}
              className="grid gap-space-1 rounded-md border border-rule p-space-3"
            >
              <p className="text-body-strong">
                {t(
                  {
                    request_recorded: 'Request recorded',
                    owner_consent: 'Owner consent',
                    required_proofs: 'Required proofs',
                    verification: 'Optional verification',
                    admin_scheduled: 'Administrator scheduling',
                    actual_completion: 'Actual completion',
                    core_occupancy: 'Core occupancy updated',
                  }[step.key],
                )}
              </p>
              <p className="text-caption text-ink-muted">
                {t(
                  {
                    complete: 'Complete',
                    pending: 'Pending',
                    blocked: 'Blocked',
                    not_required: 'Not required',
                  }[step.state],
                )}
                {step.at
                  ? ` · ${
                      step.key === 'verification'
                        ? date(step.at.slice(0, 10))
                        : time(step.at, workspace.timezone)
                    }`
                  : ''}
              </p>
            </li>
          ))}
        </ol>
        <p className="mt-space-3 text-caption text-ink-muted">
          {t(
            'Progress is derived from the existing P18 move and Core occupancy. No second tenant or occupancy record is created.',
          )}
        </p>
      </Card>
    </>
  );
}
