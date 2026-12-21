// Keep transfer record, final certificate and Core ownership comparison separate.
'use client';

import {
  finishTransferTransitionAction,
  recordTransferOwnershipReportAction,
} from '@/app/(resident)/tenancy/actions';
import { Banner } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextInput } from '@/components/ui/text-input';
import {
  finishTransferInputSchema,
  ownershipReportInputSchema,
  type OwnershipComparison as OwnershipComparisonValue,
  type TransferCaseDetail,
} from '@/modules/tenancy/schemas/transfers/validation';
import { useId } from 'react';
import { useTenancyPresentation } from './presentation';

export function OwnershipComparison({
  detail,
  comparison,
  canWrite,
}: {
  detail: TransferCaseDetail;
  comparison: OwnershipComparisonValue;
  canWrite: boolean;
}) {
  const { t, date } = useTenancyPresentation();
  const id = useId();
  const recordOnly = detail.case.transfer_record_mode === 'record_only';
  const buyerIsCurrentOwner = comparison.expected_buyer?.membership_id
    ? comparison.current_owners.some(
        (owner) =>
          owner.membership_id === comparison.expected_buyer?.membership_id,
      )
    : false;
  return (
    <Card
      title={t('Ownership and Transfer Boundary')}
      description={t(
        'A society record is not a legal-title decision and never changes Core ownership by itself.',
      )}
    >
      <div className="grid gap-space-4">
        <Banner tone={recordOnly ? 'warning' : 'info'}>
          <strong>
            {t(recordOnly ? 'Record Only' : 'Committee Decision')}.
          </strong>{' '}
          {t(
            recordOnly
              ? 'This process records an actual external transaction without inventing committee approval.'
              : 'The formal committee decision remains separate from the record and actual ownership.',
          )}
        </Banner>
        <div className="grid gap-space-2">
          <p>
            <strong>{t('Expected sellers')}:</strong>{' '}
            {comparison.expected_sellers
              .map((party) => party.name)
              .join(', ') || t('None')}
          </p>
          <p>
            <strong>{t('Current Core owners')}:</strong>{' '}
            {comparison.current_owners.map((party) => party.name).join(', ') ||
              t('None')}
          </p>
          <p>
            <strong>{t('Active tenants retained')}:</strong>{' '}
            {comparison.active_tenants.map((party) => party.name).join(', ') ||
              t('None')}
          </p>
          <p>
            <strong>{t('Expected buyer')}:</strong>{' '}
            {comparison.expected_buyer?.name ?? t('Not recorded')}
            {comparison.expected_buyer?.has_verified_link
              ? ` · ${t('Linked membership')}`
              : ` · ${t('Missing verified buyer link')}`}
          </p>
        </div>
        {comparison.seller_access_mismatch ? (
          <Banner tone="danger">
            {t(
              'Seller access no longer matches the saved case parties. Review the separate Core owner operation before relying on this case.',
            )}
          </Banner>
        ) : (
          <Banner tone="success">
            {t('Saved sellers still match the current Core owner links.')}
          </Banner>
        )}
        {!comparison.expected_buyer?.has_verified_link ? (
          <Banner tone="warning">
            {t(
              'The buyer has no verified membership link. A typed name is not proof of ownership.',
            )}
          </Banner>
        ) : !buyerIsCurrentOwner ? (
          <Banner tone="warning">
            {t(
              'The linked buyer is not yet a current Core owner. This comparison does not grant ownership or access.',
            )}
          </Banner>
        ) : null}
        {comparison.current_owners.length === 0 ? (
          <Banner tone="danger">
            {t(
              'Core shows this unit with no active owner. Resolve that separately before relying on access.',
            )}
          </Banner>
        ) : null}
        {comparison.active_tenants.length ? (
          <Banner tone="info">
            {t(
              'Active tenants remain intact. A sale does not automatically end their tenancy or remove household access.',
            )}
          </Banner>
        ) : null}
        {recordOnly ? (
          detail.case.ownership_reported_on ? (
            <p className="text-caption text-ink-muted">
              {t('Actual record date')}:{' '}
              {date(detail.case.ownership_reported_on)}
              {' · '}
              {detail.case.ownership_document_reference}
            </p>
          ) : canWrite ? (
            <ModuleActionForm
              action={recordTransferOwnershipReportAction}
              idempotent
              submitLabel={t('Save Record-only Ownership Report')}
              input={(form, clientRequestId) =>
                ownershipReportInputSchema.parse({
                  caseId: detail.case.id,
                  expectedVersion: detail.case.version,
                  actualDate: form.get('actualDate'),
                  documentReference: form.get('documentReference'),
                  attestation: form.get('attestation'),
                  clientRequestId,
                })
              }
            >
              <TextInput
                id={`${id}-actual`}
                label={t('Actual External Record Date')}
                name="actualDate"
                required
                type="date"
              />
              <TextInput
                id={`${id}-reference`}
                label={t('External Document Reference')}
                maxLength={160}
                name="documentReference"
                required
              />
              <TextInput
                id={`${id}-attestation`}
                label={t('Administrator Record Attestation')}
                maxLength={1000}
                name="attestation"
                required
              />
              <p className="text-caption text-ink-muted">
                {t(
                  'Do not upload a sale deed here. This reference records a society process, not title.',
                )}
              </p>
            </ModuleActionForm>
          ) : null
        ) : null}
        {detail.case.stage === 'completed' &&
        !detail.case.internal_checklist_completed_at &&
        canWrite ? (
          <ModuleActionForm
            action={finishTransferTransitionAction}
            confirmMessage={t(
              'Finish the internal checklist? Parties, dues and the required current NOC are checked again. Core ownership will not change.',
            )}
            submitLabel={t('Finish Internal Checklist')}
            input={() =>
              finishTransferInputSchema.parse({
                caseId: detail.case.id,
                expectedVersion: detail.case.version,
              })
            }
          >
            <p className="text-caption text-ink-muted">
              {detail.case.handover_final_noc_required
                ? t('A current final NOC is required for this checklist.')
                : t('No final NOC is required by the frozen case rule.')}
            </p>
          </ModuleActionForm>
        ) : detail.case.internal_checklist_completed_at ? (
          <Banner tone="success">
            {t('The internal checklist was finished separately.')}
          </Banner>
        ) : null}
      </div>
    </Card>
  );
}
