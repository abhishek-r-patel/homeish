// Renew an active tenant term privately without creating another occupancy.
'use client';

import {
  confirmTenancyRenewalAction,
  decideTenancyRenewalAction,
  proposeTenancyRenewalAction,
} from '@/app/(resident)/tenancy/actions';
import { Banner } from '@/components/ui/feedback';
import { FileUpload, type UploadFile } from '@/components/ui/file-upload';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { publicEnvironment } from '@/core/config/public-env';
import { FILE_CONTENT_TYPES, MAX_FILE_BYTES } from '@/core/files/constraints';
import {
  tenancyAgreementTypeSchema,
  type TenancyMoveDetail,
} from '@/modules/tenancy/schemas/moves/validation';
import {
  tenancyRenewalPathSchema,
  transitionRenewalConfirmInputSchema,
  transitionRenewalDecisionInputSchema,
  transitionRenewalInputSchema,
  type TransitionRenewal,
} from '@/modules/tenancy/schemas/moves/transition-validation';
import { useEffect, useId, useRef, useState } from 'react';
import { z } from 'zod';
import { TenancyDocumentLink } from './documents';
import { useTenancyPresentation } from './presentation';

const uploadResultSchema = z
  .object({
    ok: z.literal(true),
    data: z.object({
      path: tenancyRenewalPathSchema,
      signedUrl: z.url(),
    }),
  })
  .strict();

export function LeaseRenewal({
  detail,
  occupancyId,
  renewals,
  audience,
  canWrite,
  today,
  request = fetch,
}: {
  detail: TenancyMoveDetail;
  occupancyId: string;
  renewals: TransitionRenewal[];
  audience: 'management' | 'resident';
  canWrite: boolean;
  today: string;
  request?: typeof fetch;
}) {
  const { t, date } = useTenancyPresentation();
  const id = useId();
  const uploadController = useRef<AbortController | null>(null);
  const [files, setFiles] = useState<readonly UploadFile[]>([]);
  const [upload, setUpload] = useState<{
    path: string;
    contentType: 'application/pdf' | 'image/jpeg' | 'image/png';
    sizeBytes: number;
  } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [startsOn, setStartsOn] = useState(() => {
    if (!detail.agreement_expires_on) return today;
    const next = new Date(`${detail.agreement_expires_on}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    return next.toISOString().slice(0, 10);
  });
  const [expiresOn, setExpiresOn] = useState('');
  const [agreementType, setAgreementType] = useState('rental');
  const pending = renewals.find((renewal) => renewal.status === 'pending');
  const editable = canWrite;

  useEffect(
    () => () => {
      uploadController.current?.abort();
    },
    [],
  );

  async function storeAgreement(selected: UploadFile) {
    uploadController.current?.abort();
    const controller = new AbortController();
    uploadController.current = controller;
    setFiles([{ file: selected.file, id: selected.id }]);
    setUpload(null);
    setMessage(t('Uploading the renewal agreement privately.'));
    try {
      const response = await request('/api/files/upload-url', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bucket: 'tenancy-files',
          occupancyId,
          contentType: selected.file.type,
          sizeBytes: selected.file.size,
        }),
        signal: controller.signal,
      });
      const value: unknown = await response.json();
      const parsed = uploadResultSchema.safeParse(value);
      if (!response.ok || !parsed.success) {
        throw new Error('The private renewal upload could not be prepared.');
      }
      const configured = new URL(publicEnvironment.NEXT_PUBLIC_SUPABASE_URL);
      const signed = new URL(parsed.data.data.signedUrl);
      const expectedPath = `${configured.pathname.replace(/\/$/, '')}/storage/v1/object/upload/sign/tenancy-files/${parsed.data.data.path}`;
      if (
        signed.origin !== configured.origin ||
        decodeURIComponent(signed.pathname) !== expectedPath
      ) {
        throw new Error('The private renewal upload link is invalid.');
      }
      const stored = await request(signed, {
        method: 'PUT',
        headers: {
          'content-type': selected.file.type,
          'x-upsert': 'false',
          'cache-control': 'max-age=3600',
        },
        body: selected.file,
        signal: controller.signal,
      });
      if (!stored.ok) throw new Error('The private renewal upload failed.');
      setUpload({
        path: parsed.data.data.path,
        contentType: selected.file.type as
          'application/pdf' | 'image/jpeg' | 'image/png',
        sizeBytes: selected.file.size,
      });
      setMessage(
        t('Private agreement uploaded. Submit the proposed term next.'),
      );
    } catch (error) {
      setFiles([
        {
          ...selected,
          error:
            error instanceof Error
              ? error.message
              : t('The private renewal upload failed.'),
        },
      ]);
      setMessage(null);
    } finally {
      if (uploadController.current === controller) {
        uploadController.current = null;
      }
    }
  }

  return (
    <Card
      title={t('Lease Renewal')}
      description={t(
        'A renewal changes the term only after the same tenant and a current owner confirm this exact agreement.',
      )}
    >
      <div className="grid gap-space-4">
        {renewals.length ? (
          renewals.map((renewal) => (
            <div
              className="grid gap-space-3 rounded-md border border-rule p-space-3"
              key={renewal.id}
            >
              <p className="text-body-strong">
                {date(renewal.proposed_starts_on)} →{' '}
                {date(renewal.proposed_expires_on)} · {t(renewal.status)}
              </p>
              <TenancyDocumentLink
                label={t('Private Renewal Agreement')}
                path={renewal.agreement_path}
                request={request}
              />
              <p className="text-caption text-ink-muted">
                {t('Tenant confirmed')}:{' '}
                {renewal.tenant_confirmed ? t('Yes') : t('No')}
                {' · '}
                {t('Current owner confirmed')}:{' '}
                {renewal.owner_confirmed ? t('Yes') : t('No')}
              </p>
              {audience === 'resident' && renewal.status === 'pending' ? (
                <ModuleActionForm
                  action={confirmTenancyRenewalAction}
                  submitLabel={t('Confirm Exact Agreement Version')}
                  input={() =>
                    transitionRenewalConfirmInputSchema.parse({
                      renewalId: renewal.id,
                      expectedVersion: renewal.version,
                    })
                  }
                >
                  <p className="text-caption text-ink-muted">
                    {t(
                      'Your confirmation is valid only for this version. It does not approve a new move.',
                    )}
                  </p>
                </ModuleActionForm>
              ) : null}
              {audience === 'management' && renewal.status === 'pending' ? (
                <ModuleActionForm
                  action={decideTenancyRenewalAction}
                  confirmMessage={t(
                    'Approve this renewal? The current tenant and owner confirmations are checked again; occupancy and access will not change.',
                  )}
                  confirmVariant="primary"
                  submitDisabled={
                    !renewal.tenant_confirmed || !renewal.owner_confirmed
                  }
                  submitLabel={t('Approve Renewal')}
                  input={() =>
                    transitionRenewalDecisionInputSchema.parse({
                      renewalId: renewal.id,
                      expectedVersion: renewal.version,
                      decision: 'approved',
                      reason: null,
                    })
                  }
                >
                  {null}
                </ModuleActionForm>
              ) : null}
              {audience === 'management' && renewal.status === 'pending' ? (
                <ModuleActionForm
                  action={decideTenancyRenewalAction}
                  confirmReason={{
                    field: 'reason',
                    label: t('Rejection Reason'),
                    maxLength: 500,
                  }}
                  submitLabel={t('Reject Renewal')}
                  input={(form) =>
                    transitionRenewalDecisionInputSchema.parse({
                      renewalId: renewal.id,
                      expectedVersion: renewal.version,
                      decision: 'rejected',
                      reason: form.get('reason'),
                    })
                  }
                >
                  {null}
                </ModuleActionForm>
              ) : null}
            </div>
          ))
        ) : (
          <p className="text-body text-ink-muted">
            {t('No renewal has been proposed for this active tenancy.')}
          </p>
        )}
        {editable && !pending ? (
          <div className="grid gap-space-3 border-t border-rule pt-space-4">
            <FileUpload
              acceptedTypes={FILE_CONTENT_TYPES}
              files={files}
              helpText={t(
                'Private PDF, JPG or PNG, up to 5 MiB. Do not upload government ID copies.',
              )}
              id={`${id}-agreement`}
              label={t('New Private Agreement')}
              maxFileBytes={MAX_FILE_BYTES}
              maxFiles={1}
              onFilesChange={(next) => {
                if (next[0]) void storeAgreement(next[0]);
                else {
                  uploadController.current?.abort();
                  uploadController.current = null;
                  setFiles([]);
                  setUpload(null);
                  setMessage(t('The agreement was removed before proposal.'));
                }
              }}
              onRetry={(file) => void storeAgreement(file)}
            />
            {message ? <p role="status">{message}</p> : null}
            <ModuleActionForm
              action={proposeTenancyRenewalAction}
              idempotent
              submitDisabled={!upload || !startsOn || !expiresOn}
              submitLabel={t('Propose Renewal')}
              input={(_, clientRequestId) =>
                transitionRenewalInputSchema.parse({
                  renewalId: null,
                  occupancyId,
                  startsOn,
                  expiresOn,
                  agreementType,
                  agreementPath: upload?.path,
                  contentType: upload?.contentType,
                  sizeBytes: upload?.sizeBytes,
                  expectedVersion: null,
                  clientRequestId,
                })
              }
            >
              <TextInput
                id={`${id}-starts`}
                label={t('New Agreement Start')}
                onChange={(event) => setStartsOn(event.currentTarget.value)}
                type="date"
                value={startsOn}
              />
              <TextInput
                id={`${id}-expires`}
                label={t('New Agreement Expiry')}
                min={startsOn}
                onChange={(event) => setExpiresOn(event.currentTarget.value)}
                required
                type="date"
                value={expiresOn}
              />
              <SelectInput
                id={`${id}-type`}
                label={t('Agreement Type')}
                onChange={(event) =>
                  setAgreementType(
                    tenancyAgreementTypeSchema.parse(event.currentTarget.value),
                  )
                }
                options={tenancyAgreementTypeSchema.options.map((value) => ({
                  value,
                  label: t(value.replaceAll('_', ' ')),
                }))}
                value={agreementType}
              />
            </ModuleActionForm>
          </div>
        ) : null}
        {detail.move.status !== 'completed' ? (
          <Banner tone="warning">
            {t(
              'Renewals are available only after the matching actual move is complete.',
            )}
          </Banner>
        ) : null}
      </div>
    </Card>
  );
}
