// Show independent work, dispute and external deposit states for each renovation permit.
'use client';
import { useId, useState } from 'react';
import { z } from 'zod';
import {
  closeTenancyPermitAction,
  raiseTenancyPermitDisputeAction,
  recordTenancyPermitDepositAction,
  resolveTenancyPermitDisputeAction,
} from '@/app/(resident)/tenancy/actions';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { FileUpload, type UploadFile } from '@/components/ui/file-upload';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { publicEnvironment } from '@/core/config/public-env';
import { FILE_CONTENT_TYPES, MAX_FILE_BYTES } from '@/core/files/constraints';
import {
  permitCloseInputSchema,
  permitDepositInputSchema,
  permitDisputeInputSchema,
  permitDisputeResolveInputSchema,
  permitEvidencePathSchema,
  type PermitOutcomeWorkspace,
} from '@/modules/tenancy/schemas/transfers/permit-validation';
import { PermitInspection } from './permit-inspection';
import { TenancyDocumentLink } from './documents';
import { useTenancyPresentation } from './presentation';

const uploadResultSchema = z
  .object({
    ok: z.literal(true),
    data: z.object({ path: permitEvidencePathSchema, signedUrl: z.url() }),
  })
  .strict();

function EvidencePicker({
  permitId,
  onPath,
}: {
  permitId: string;
  onPath: (path: string | null) => void;
}) {
  const { t } = useTenancyPresentation();
  const id = useId();
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  async function upload(selected: readonly UploadFile[]) {
    const file = selected[0];
    setFiles(file ? [file] : []);
    onPath(null);
    if (!file) return;
    try {
      const response = await fetch('/api/files/upload-url', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bucket: 'tenancy-files',
          permitId,
          contentType: file.file.type,
          sizeBytes: file.file.size,
        }),
      });
      const parsed = uploadResultSchema.safeParse(await response.json());
      if (!response.ok || !parsed.success) {
        throw new Error(
          'The private permit evidence upload could not be prepared.',
        );
      }
      const configured = new URL(publicEnvironment.NEXT_PUBLIC_SUPABASE_URL);
      const signed = new URL(parsed.data.data.signedUrl);
      const expectedPath = `${configured.pathname.replace(/\/$/, '')}/storage/v1/object/upload/sign/tenancy-files/${parsed.data.data.path}`;
      if (
        signed.origin !== configured.origin ||
        decodeURIComponent(signed.pathname) !== expectedPath
      ) {
        throw new Error('The private permit evidence link is invalid.');
      }
      const stored = await fetch(signed, {
        method: 'PUT',
        headers: {
          'content-type': file.file.type,
          'x-upsert': 'false',
          'cache-control': 'max-age=3600',
        },
        body: file.file,
      });
      if (!stored.ok)
        throw new Error('The private permit evidence upload failed.');
      onPath(parsed.data.data.path);
      setMessage(t('Private evidence uploaded.'));
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : t('The evidence upload failed.'),
      );
    }
  }
  return (
    <>
      <FileUpload
        acceptedTypes={FILE_CONTENT_TYPES}
        files={files}
        helpText={t('Private PDF, JPG or PNG, up to 5 MiB.')}
        id={`${id}-file`}
        label={t('Supporting Evidence')}
        maxFileBytes={MAX_FILE_BYTES}
        maxFiles={1}
        onFilesChange={(next) => void upload(next)}
        onRetry={(file) => void upload([file])}
      />
      {message ? (
        <p role="status" className="text-caption text-ink-muted">
          {message}
        </p>
      ) : null}
    </>
  );
}

export function PermitOutcomes({
  workspace,
}: {
  workspace: PermitOutcomeWorkspace;
}) {
  const { t, balance, date } = useTenancyPresentation();
  const id = useId();
  const [disputePath, setDisputePath] = useState<string | null>(null);
  const [depositPath, setDepositPath] = useState<string | null>(null);
  return (
    <section className="grid min-w-0 gap-space-5" id="permit-outcomes">
      <header className="grid gap-space-2">
        <h2 className="text-heading font-semibold">
          {t('Renovation Inspection and Settlement')}
        </h2>
        <p className="text-body text-ink-muted">
          {t(
            'Work closure, dispute resolution and external deposit balance are separate. Homeish never moves or refunds money.',
          )}
        </p>
      </header>
      {workspace.permits.length ? (
        workspace.permits.map((permit) => (
          <Card
            key={permit.id}
            title={`${permit.unit_number} · ${t(permit.scope)}`}
          >
            <div className="grid gap-space-4">
              <Banner
                tone={
                  permit.work_closed && BigInt(permit.held_paise) === BigInt(0)
                    ? 'success'
                    : 'neutral'
                }
              >
                {t('Work')}:{' '}
                {permit.work_closed ? t('Closed') : t(permit.status)}
                {' · '}
                {t('External amount held')}: {balance(permit.held_paise)}
              </Banner>
              <section className="grid gap-space-3">
                <h3 className="text-body-strong">
                  {t('Common-area Inspections')}
                </h3>
                <PermitInspection
                  canInspect={workspace.can_inspect}
                  myMembershipId={workspace.my_membership_id}
                  permit={permit}
                  supervisors={workspace.supervisors}
                />
              </section>
              <section className="grid gap-space-3 border-t border-rule pt-space-4">
                <h3 className="text-body-strong">{t('Disputes')}</h3>
                {permit.disputes.length ? (
                  permit.disputes.map((dispute) => (
                    <div
                      className="grid gap-space-2 rounded-md border border-rule p-space-3"
                      key={dispute.id}
                    >
                      <p className="text-body-strong">
                        {t(dispute.status)} ·{' '}
                        {date(dispute.created_at.slice(0, 10))}
                      </p>
                      <p className="text-body">{dispute.summary}</p>
                      {dispute.outcome ? (
                        <p className="text-body">{dispute.outcome}</p>
                      ) : null}
                      {dispute.evidence_path ? (
                        <TenancyDocumentLink
                          label={t('Dispute Evidence')}
                          path={dispute.evidence_path}
                        />
                      ) : null}
                      {workspace.can_manage && dispute.status === 'open' ? (
                        <ModuleActionForm
                          action={resolveTenancyPermitDisputeAction}
                          confirmReason={{
                            field: 'outcome',
                            label: t('Resolution Outcome'),
                            maxLength: 2000,
                          }}
                          submitLabel={t('Resolve Dispute')}
                          input={(form) =>
                            permitDisputeResolveInputSchema.parse({
                              disputeId: dispute.id,
                              expectedVersion: dispute.version,
                              outcome: form.get('outcome'),
                            })
                          }
                        >
                          {null}
                        </ModuleActionForm>
                      ) : null}
                    </div>
                  ))
                ) : (
                  <p className="text-caption text-ink-muted">
                    {t('No permit dispute is open or recorded.')}
                  </p>
                )}
                {workspace.can_dispute ? (
                  <ModuleActionForm
                    action={raiseTenancyPermitDisputeAction}
                    idempotent
                    submitLabel={t('Raise Private Dispute')}
                    input={(form, clientRequestId) =>
                      permitDisputeInputSchema.parse({
                        permitId: permit.id,
                        expectedVersion: permit.version,
                        summary: form.get('summary'),
                        evidencePath: disputePath,
                        clientRequestId,
                      })
                    }
                  >
                    <TextInput
                      id={`${id}-dispute-${permit.id}`}
                      label={t('Dispute Summary')}
                      maxLength={2000}
                      name="summary"
                      required
                    />
                    <EvidencePicker
                      onPath={setDisputePath}
                      permitId={permit.id}
                    />
                  </ModuleActionForm>
                ) : null}
              </section>
              <section className="grid gap-space-3 border-t border-rule pt-space-4">
                <h3 className="text-body-strong">
                  {t('External Deposit Evidence')}
                </h3>
                {permit.deposit_events.length ? (
                  permit.deposit_events.map((event) => (
                    <div className="grid gap-space-1" key={event.id}>
                      <p className="text-body-strong">
                        {t(event.kind)} · {balance(event.amount_paise)} ·{' '}
                        {date(event.effective_on)}
                      </p>
                      <p className="text-caption text-ink-muted">
                        {event.external_reference}
                        {event.reason ? ` · ${event.reason}` : ''}
                      </p>
                      {event.evidence_path ? (
                        <TenancyDocumentLink
                          label={t('Deposit Evidence')}
                          path={event.evidence_path}
                        />
                      ) : null}
                    </div>
                  ))
                ) : (
                  <p className="text-caption text-ink-muted">
                    {t(
                      'No external receipt, refund or retention was recorded.',
                    )}
                  </p>
                )}
                {workspace.can_manage ? (
                  <ModuleActionForm
                    action={recordTenancyPermitDepositAction}
                    idempotent
                    submitLabel={t('Record External Deposit Evidence')}
                    input={(form, clientRequestId) =>
                      permitDepositInputSchema.parse({
                        permitId: permit.id,
                        kind: form.get('kind'),
                        amountPaise: Number(form.get('amountPaise')),
                        effectiveOn: form.get('effectiveOn'),
                        externalReference: form.get('externalReference'),
                        reason: form.get('reason') || null,
                        evidencePath: depositPath,
                        clientRequestId,
                      })
                    }
                  >
                    <SelectInput
                      id={`${id}-deposit-kind-${permit.id}`}
                      label={t('External Event')}
                      name="kind"
                      options={[
                        { value: 'receipt', label: t('Receipt') },
                        { value: 'refund', label: t('Refund') },
                        {
                          value: 'retention',
                          label: t('Authorised Retention'),
                        },
                      ]}
                      defaultValue="receipt"
                    />
                    <TextInput
                      id={`${id}-amount-${permit.id}`}
                      label={t('Amount in Paise')}
                      min={1}
                      name="amountPaise"
                      type="number"
                      required
                    />
                    <TextInput
                      id={`${id}-date-${permit.id}`}
                      label={t('External Event Date')}
                      name="effectiveOn"
                      type="date"
                      required
                    />
                    <TextInput
                      id={`${id}-reference-${permit.id}`}
                      label={t('External Reference')}
                      maxLength={160}
                      name="externalReference"
                      required
                    />
                    <TextInput
                      id={`${id}-reason-${permit.id}`}
                      label={t('Reason (Required for Retention)')}
                      maxLength={1000}
                      name="reason"
                    />
                    <EvidencePicker
                      onPath={setDepositPath}
                      permitId={permit.id}
                    />
                    <Banner tone="neutral">
                      {t(
                        'This records external evidence only. It never receives, refunds, withholds or posts money.',
                      )}
                    </Banner>
                  </ModuleActionForm>
                ) : null}
              </section>
              {workspace.can_manage && !permit.work_closed ? (
                <ModuleActionForm
                  action={closeTenancyPermitAction}
                  confirmReason={{
                    field: 'outcome',
                    label: t('Closure Outcome'),
                    maxLength: 1000,
                  }}
                  submitLabel={t('Close Renovation Work')}
                  input={(form) =>
                    permitCloseInputSchema.parse({
                      permitId: permit.id,
                      expectedVersion: permit.version,
                      outcome: form.get('outcome'),
                    })
                  }
                >
                  {null}
                </ModuleActionForm>
              ) : null}
            </div>
          </Card>
        ))
      ) : (
        <EmptyState
          description={t(
            'Assigned inspections, private disputes and external deposit records appear here.',
          )}
          title={t('No Renovation Outcomes')}
        />
      )}
    </section>
  );
}
