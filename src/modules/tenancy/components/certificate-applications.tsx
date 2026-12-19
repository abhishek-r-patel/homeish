// Request, review and issue private numbered certificates on existing tenancy screens.
'use client';
import { useId, useState } from 'react';
import { z } from 'zod';
import {
  decideTenancyApplicationAction,
  decideTenancyApplicationReviewAction,
  issueTenancyApplicationCertificateAction,
  requestTenancyApplicationReviewAction,
  revokeTenancyApplicationCertificateAction,
  saveTenancyApplicationRuleAction,
  submitTenancyApplicationAction,
  withdrawTenancyApplicationAction,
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
  applicationDecisionInputSchema,
  applicationIssueInputSchema,
  applicationReviewDecisionInputSchema,
  applicationReviewInputSchema,
  applicationRevokeInputSchema,
  applicationRuleInputSchema,
  applicationSubmitInputSchema,
  applicationWithdrawInputSchema,
  certificatePurposeSchema,
  applicationEvidencePathSchema,
  type CertificateApplication,
  type CertificateApplicationWorkspace,
} from '@/modules/tenancy/schemas/transfers/application-validation';
import { TenancyDocumentLink } from './documents';
import { useTenancyPresentation } from './presentation';

const uploadResultSchema = z
  .object({
    ok: z.literal(true),
    data: z.object({
      path: applicationEvidencePathSchema,
      signedUrl: z.url(),
    }),
  })
  .strict();

const PURPOSE_LABELS = {
  residence: 'Residence Proof',
  address: 'Address Letter',
  sale: 'Sale Letter',
  lease: 'Lease Letter',
  property: 'Property Letter',
  bank_address: 'Bank Address Letter',
  status: 'Dated Status Letter',
  clearance: 'No-dues Clearance',
  parking: 'Parking Letter',
  renovation: 'Renovation Application',
  other: 'Other',
} as const;

function textInput(
  form: FormData,
  key: string,
  nullable = false,
): string | null {
  const value = form.get(key);
  if (typeof value !== 'string' || !value.trim()) return nullable ? null : '';
  return value.trim();
}

function ApplicationUploadForm({
  application,
  occupancyId,
  purpose,
  disabled = false,
  request = fetch,
}: {
  application?: CertificateApplication;
  occupancyId: string;
  purpose: CertificateApplication['purpose'];
  disabled?: boolean;
  request?: typeof fetch;
}) {
  const { t } = useTenancyPresentation();
  const id = useId();
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [paths, setPaths] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  async function upload(selected: readonly UploadFile[]) {
    setFiles([...selected]);
    setPaths([]);
    setMessage(t('Uploading evidence privately. Nothing is attached yet.'));
    try {
      const next = await Promise.all(
        selected.map(async (file) => {
          const response = await request('/api/files/upload-url', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              bucket: 'tenancy-files',
              applicationOccupancyId: occupancyId,
              contentType: file.file.type,
              sizeBytes: file.file.size,
            }),
          });
          const parsed = uploadResultSchema.safeParse(await response.json());
          if (!response.ok || !parsed.success) {
            throw new Error(
              'The private evidence upload could not be prepared.',
            );
          }
          const configured = new URL(
            publicEnvironment.NEXT_PUBLIC_SUPABASE_URL,
          );
          const signed = new URL(parsed.data.data.signedUrl);
          const expectedPath = `${configured.pathname.replace(/\/$/, '')}/storage/v1/object/upload/sign/tenancy-files/${parsed.data.data.path}`;
          if (
            signed.origin !== configured.origin ||
            decodeURIComponent(signed.pathname) !== expectedPath
          ) {
            throw new Error('The private evidence upload link is invalid.');
          }
          const stored = await request(signed, {
            method: 'PUT',
            headers: {
              'content-type': file.file.type,
              'x-upsert': 'false',
              'cache-control': 'max-age=3600',
            },
            body: file.file,
          });
          if (!stored.ok)
            throw new Error('The private evidence upload failed.');
          return parsed.data.data.path;
        }),
      );
      setPaths(next);
      setMessage(
        t('Private evidence uploaded. Submit it with the application next.'),
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : t('The private evidence upload failed. Retry.'),
      );
      setPaths([]);
    }
  }
  return (
    <ModuleActionForm
      action={submitTenancyApplicationAction}
      idempotent
      submitDisabled={
        disabled || (files.length > 0 && paths.length !== files.length)
      }
      submitLabel={t(
        application ? 'Resubmit Application' : 'Submit Application',
      )}
      input={(form, clientRequestId) =>
        applicationSubmitInputSchema.parse({
          applicationId: application?.id ?? null,
          occupancyId,
          purpose,
          explanation: textInput(form, 'explanation', true),
          references: textInput(form, 'references', true),
          files: paths,
          expectedVersion: application?.version ?? null,
          clientRequestId,
        })
      }
    >
      <FileUpload
        acceptedTypes={FILE_CONTENT_TYPES}
        files={files}
        helpText={t(
          'Up to five private PDF, JPG or PNG files, each up to 5 MiB. Do not upload government ID copies or full account numbers.',
        )}
        id={`${id}-files`}
        label={t('Application Evidence')}
        maxFileBytes={MAX_FILE_BYTES}
        maxFiles={5}
        onFilesChange={(next) => void upload(next)}
        onRetry={() => void upload(files)}
      />
      <TextInput
        id={`${id}-explanation`}
        label={t('Purpose Explanation (Required for Other)')}
        maxLength={1000}
        name="explanation"
      />
      <TextInput
        id={`${id}-references`}
        label={t('Authorised Evidence References (Optional)')}
        maxLength={1000}
        name="references"
      />
      {message ? (
        <p role="status" className="text-caption text-ink-muted">
          {message}
        </p>
      ) : null}
    </ModuleActionForm>
  );
}

export function CertificateApplications({
  workspace,
  request = fetch,
}: {
  workspace: CertificateApplicationWorkspace;
  request?: typeof fetch;
}) {
  const { t, date } = useTenancyPresentation();
  const id = useId();
  const [purpose, setPurpose] = useState<
    (typeof certificatePurposeSchema.options)[number]
  >(workspace.rules.find((rule) => rule.active)?.purpose ?? 'residence');
  const [occupancyId, setOccupancyId] = useState(
    workspace.occupancies[0]?.id ?? '',
  );
  const currentRule = workspace.rules.find(
    (rule) => rule.purpose === purpose && rule.active,
  );
  const canSubmit =
    workspace.can_apply &&
    workspace.can_write &&
    Boolean(currentRule && occupancyId);
  return (
    <section className="grid min-w-0 gap-space-5" id="certificate-applications">
      <header className="grid gap-space-2">
        <h2 className="text-heading font-semibold">
          {t('Certificate Applications')}
        </h2>
        <p className="text-body text-ink-muted">
          {t(
            'Private applications are reviewed by an administrator. A factual letter never grants a sale, ownership, renovation or gate decision.',
          )}
        </p>
      </header>
      {workspace.can_manage && workspace.can_write ? (
        <Card title={t('Application Rules')}>
          <ModuleActionForm
            action={saveTenancyApplicationRuleAction}
            idempotent
            submitLabel={t('Save Purpose Rule')}
            input={(form, clientRequestId) =>
              applicationRuleInputSchema.parse({
                purpose,
                eligibleApplicants: ['owner', 'tenant', 'resident'].filter(
                  (value) => form.getAll('eligibleApplicants').includes(value),
                ),
                evidenceChecklist: (textInput(form, 'evidenceChecklist') ?? '')
                  .split(',')
                  .map((item) => item.trim())
                  .filter(Boolean),
                expiresInDays: textInput(form, 'expiresInDays')
                  ? Number(textInput(form, 'expiresInDays'))
                  : null,
                active: form.get('active') === 'on',
                clientRequestId,
              })
            }
          >
            <SelectInput
              id={`${id}-rule-purpose`}
              label={t('Purpose')}
              onChange={(event) =>
                setPurpose(
                  certificatePurposeSchema.parse(event.currentTarget.value),
                )
              }
              options={certificatePurposeSchema.options.map((value) => ({
                value,
                label: t(PURPOSE_LABELS[value]),
              }))}
              value={purpose}
            />
            <fieldset className="grid gap-space-2">
              <legend className="text-body-strong">
                {t('Eligible Applicants')}
              </legend>
              {['owner', 'tenant', 'resident'].map((value) => (
                <label
                  className="flex min-h-12 items-center gap-space-2"
                  key={value}
                >
                  <input
                    defaultChecked={value !== 'resident'}
                    name="eligibleApplicants"
                    type="checkbox"
                    value={value}
                  />
                  {t(value)}
                </label>
              ))}
            </fieldset>
            <TextInput
              id={`${id}-checklist`}
              label={t('Evidence Checklist (Comma-separated)')}
              maxLength={1000}
              name="evidenceChecklist"
            />
            <TextInput
              id={`${id}-expiry`}
              label={t('Validity Days (Optional)')}
              max={3650}
              min={1}
              name="expiresInDays"
              type="number"
            />
            <label className="flex min-h-12 items-center gap-space-2">
              <input defaultChecked name="active" type="checkbox" />
              {t('Purpose is open for private applications')}
            </label>
          </ModuleActionForm>
        </Card>
      ) : null}
      {workspace.can_apply ? (
        <Card title={t('New Private Application')}>
          {workspace.rules.filter((rule) => rule.active).length ? (
            <div className="grid gap-space-3">
              <SelectInput
                id={`${id}-occupancy`}
                label={t('Your Unit Link')}
                onChange={(event) => setOccupancyId(event.currentTarget.value)}
                options={workspace.occupancies.map((occupancy) => ({
                  value: occupancy.id,
                  label: `${occupancy.unit_number} · ${t(occupancy.applicant_type)}`,
                }))}
                value={occupancyId}
              />
              <SelectInput
                id={`${id}-purpose`}
                label={t('Requested Fact')}
                onChange={(event) =>
                  setPurpose(
                    certificatePurposeSchema.parse(event.currentTarget.value),
                  )
                }
                options={workspace.rules
                  .filter((rule) => rule.active)
                  .map((rule) => ({
                    value: rule.purpose,
                    label: t(PURPOSE_LABELS[rule.purpose]),
                  }))}
                value={purpose}
              />
              {currentRule ? (
                <Banner tone="neutral">
                  {currentRule.evidence_checklist.length
                    ? currentRule.evidence_checklist.join(' · ')
                    : t('No additional evidence is listed for this purpose.')}
                </Banner>
              ) : null}
              <ApplicationUploadForm
                disabled={!canSubmit}
                occupancyId={occupancyId}
                purpose={purpose}
                request={request}
              />
            </div>
          ) : (
            <EmptyState
              description={t(
                'An administrator has not opened any application purpose for this society.',
              )}
              title={t('No Purpose Available')}
            />
          )}
        </Card>
      ) : null}
      <Card title={t('Application History')}>
        {workspace.applications.length ? (
          workspace.applications.map((application) => (
            <article
              className="grid gap-space-3 border-b border-rule py-space-4"
              key={application.id}
            >
              <div className="flex flex-wrap items-start justify-between gap-space-2">
                <div>
                  <h3 className="text-body-strong">
                    {t(PURPOSE_LABELS[application.purpose])} ·{' '}
                    {application.unit_number} · {application.applicant_name}
                  </h3>
                  <p className="text-caption text-ink-muted">
                    {t(application.status)} ·{' '}
                    {date(application.created_at.slice(0, 10))}
                  </p>
                </div>
              </div>
              {application.reason ? (
                <Banner
                  tone={
                    application.status === 'approved' ||
                    application.status === 'issued'
                      ? 'success'
                      : 'warning'
                  }
                >
                  {application.reason}
                </Banner>
              ) : null}
              {application.files.map((file) => (
                <TenancyDocumentLink
                  key={file.id}
                  label={t('Private Evidence')}
                  path={file.path}
                  request={request}
                />
              ))}
              {application.certificates.map((certificate) => (
                <div className="grid gap-space-2" key={certificate.id}>
                  <p className="text-body-strong">
                    {certificate.number}
                    {certificate.revoked_at ? ` · ${t('Revoked')}` : ''}
                    {certificate.expires_on
                      ? ` · ${t('Valid until {date}', {
                          date: date(certificate.expires_on),
                        })}`
                      : ''}
                  </p>
                  {certificate.path ? (
                    <TenancyDocumentLink
                      label={certificate.number}
                      path={certificate.path}
                      request={request}
                    />
                  ) : null}
                  {workspace.can_manage &&
                  workspace.can_write &&
                  !certificate.revoked_at ? (
                    <ModuleActionForm
                      action={revokeTenancyApplicationCertificateAction}
                      confirmReason={{
                        field: 'reason',
                        label: t('Revocation Reason'),
                        maxLength: 500,
                      }}
                      submitLabel={t('Revoke Certificate')}
                      input={(form) =>
                        applicationRevokeInputSchema.parse({
                          applicationId: application.id,
                          certificateId: certificate.id,
                          reason: form.get('reason'),
                        })
                      }
                    >
                      {null}
                    </ModuleActionForm>
                  ) : null}
                </div>
              ))}
              {workspace.can_manage &&
              workspace.can_write &&
              ['submitted', 'reopened'].includes(application.status) ? (
                <div className="grid gap-space-2">
                  {(['needs_information', 'refused', 'approved'] as const).map(
                    (decision) => (
                      <ModuleActionForm
                        action={decideTenancyApplicationAction}
                        key={decision}
                        confirmReason={
                          decision === 'approved'
                            ? undefined
                            : {
                                field: 'reason',
                                label: t('Decision Reason'),
                                maxLength: 1000,
                              }
                        }
                        submitLabel={t(
                          decision === 'needs_information'
                            ? 'Request Missing Information'
                            : decision === 'approved'
                              ? 'Approve Application'
                              : 'Refuse Application',
                        )}
                        input={(form) =>
                          applicationDecisionInputSchema.parse({
                            applicationId: application.id,
                            expectedVersion: application.version,
                            decision,
                            reason:
                              decision === 'approved'
                                ? null
                                : form.get('reason'),
                          })
                        }
                      >
                        {null}
                      </ModuleActionForm>
                    ),
                  )}
                </div>
              ) : null}
              {workspace.can_manage &&
              workspace.can_write &&
              application.status === 'review_requested' ? (
                <ModuleActionForm
                  action={decideTenancyApplicationReviewAction}
                  confirmReason={{
                    field: 'reason',
                    label: t('Review Reason'),
                    maxLength: 1000,
                  }}
                  submitLabel={t('Reopen or Uphold Refusal')}
                  input={(form) =>
                    applicationReviewDecisionInputSchema.parse({
                      applicationId: application.id,
                      expectedVersion: application.version,
                      decision:
                        form.get('decision') === 'reopened'
                          ? 'reopened'
                          : 'upheld',
                      reason: form.get('reason'),
                    })
                  }
                >
                  <SelectInput
                    id={`${id}-review-${application.id}`}
                    label={t('Review Outcome')}
                    name="decision"
                    options={[
                      { value: 'reopened', label: t('Reopen') },
                      { value: 'upheld', label: t('Uphold Refusal') },
                    ]}
                    defaultValue="upheld"
                  />
                </ModuleActionForm>
              ) : null}
              {workspace.can_manage &&
              workspace.can_write &&
              application.status === 'approved' ? (
                <ModuleActionForm
                  action={issueTenancyApplicationCertificateAction}
                  idempotent
                  submitLabel={t('Prepare and Issue Certificate')}
                  input={(_, clientRequestId) =>
                    applicationIssueInputSchema.parse({
                      applicationId: application.id,
                      expectedVersion: application.version,
                      signatoryDesignation: 'Secretary',
                      clientRequestId,
                    })
                  }
                >
                  <p className="text-caption text-ink-muted">
                    {t(
                      'Current authority and required dues are checked again. The PDF becomes an immutable numbered record.',
                    )}
                  </p>
                </ModuleActionForm>
              ) : null}
              {application.can_edit ? (
                <ApplicationUploadForm
                  application={application}
                  occupancyId={application.occupancy_id}
                  purpose={application.purpose}
                  request={request}
                />
              ) : null}
              {workspace.can_apply &&
              application.status === 'refused' &&
              !application.events.some(
                (event) => event.action === 'review_requested',
              ) ? (
                <ModuleActionForm
                  action={requestTenancyApplicationReviewAction}
                  confirmReason={{
                    field: 'reason',
                    label: t('Review Reason'),
                    maxLength: 1000,
                  }}
                  submitLabel={t('Request One Review')}
                  input={(form) =>
                    applicationReviewInputSchema.parse({
                      applicationId: application.id,
                      expectedVersion: application.version,
                      reason: form.get('reason'),
                    })
                  }
                >
                  {null}
                </ModuleActionForm>
              ) : null}
              {workspace.can_apply &&
              !['issued', 'withdrawn', 'closed'].includes(
                application.status,
              ) ? (
                <ModuleActionForm
                  action={withdrawTenancyApplicationAction}
                  confirmReason={{
                    field: 'reason',
                    label: t('Withdrawal Reason'),
                    maxLength: 500,
                  }}
                  submitLabel={t('Withdraw Application')}
                  input={(form) =>
                    applicationWithdrawInputSchema.parse({
                      applicationId: application.id,
                      expectedVersion: application.version,
                      reason: form.get('reason'),
                    })
                  }
                >
                  {null}
                </ModuleActionForm>
              ) : null}
            </article>
          ))
        ) : (
          <EmptyState
            description={t(
              'Private requests, decisions and issued documents will appear here.',
            )}
            title={t('No Certificate Applications')}
          />
        )}
      </Card>
    </section>
  );
}
