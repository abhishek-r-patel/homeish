// Record private before, after and corrective renovation inspections.
'use client';
import { useId, useState } from 'react';
import { z } from 'zod';
import { recordTenancyPermitInspectionAction } from '@/app/(resident)/tenancy/actions';
import { Banner } from '@/components/ui/feedback';
import { FileUpload, type UploadFile } from '@/components/ui/file-upload';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { publicEnvironment } from '@/core/config/public-env';
import { FILE_CONTENT_TYPES, MAX_FILE_BYTES } from '@/core/files/constraints';
import {
  permitEvidencePathSchema,
  permitInspectionInputSchema,
} from '@/modules/tenancy/schemas/transfers/permit-validation';
import { TenancyDocumentLink } from './documents';
import { useTenancyPresentation } from './presentation';

type OutcomePermit = {
  id: string;
  inspections: Array<{
    id: string;
    phase: 'before' | 'after' | 'recheck';
    result: 'passed' | 'issue' | 'not_started';
    notes: string;
    evidence_path: string | null;
    assigned_membership_id: string | null;
    created_at: string;
  }>;
};

const uploadResultSchema = z
  .object({
    ok: z.literal(true),
    data: z.object({
      path: permitEvidencePathSchema,
      signedUrl: z.url(),
    }),
  })
  .strict();

export function PermitInspection({
  permit,
  canInspect,
  myMembershipId,
  supervisors,
  request = fetch,
}: {
  permit: OutcomePermit;
  canInspect: boolean;
  myMembershipId: string | null;
  supervisors: Array<{ membership_id: string; name: string }>;
  request?: typeof fetch;
}) {
  const { t } = useTenancyPresentation();
  const id = useId();
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [path, setPath] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [phase, setPhase] = useState<'before' | 'after' | 'recheck'>('before');
  const [result, setResult] = useState<'passed' | 'issue' | 'not_started'>(
    'not_started',
  );
  const [assignedId, setAssignedId] = useState(
    myMembershipId ?? supervisors[0]?.membership_id ?? '',
  );

  async function upload(selected: readonly UploadFile[]) {
    const file = selected[0];
    setFiles(file ? [file] : []);
    setPath(null);
    if (!file) return;
    try {
      const response = await request('/api/files/upload-url', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bucket: 'tenancy-files',
          permitId: permit.id,
          contentType: file.file.type,
          sizeBytes: file.file.size,
        }),
      });
      const parsed = uploadResultSchema.safeParse(await response.json());
      if (!response.ok || !parsed.success) {
        throw new Error('The private inspection upload could not be prepared.');
      }
      const configured = new URL(publicEnvironment.NEXT_PUBLIC_SUPABASE_URL);
      const signed = new URL(parsed.data.data.signedUrl);
      const expectedPath = `${configured.pathname.replace(/\/$/, '')}/storage/v1/object/upload/sign/tenancy-files/${parsed.data.data.path}`;
      if (
        signed.origin !== configured.origin ||
        decodeURIComponent(signed.pathname) !== expectedPath
      ) {
        throw new Error('The private inspection upload link is invalid.');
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
      if (!stored.ok) throw new Error('The private inspection upload failed.');
      setPath(parsed.data.data.path);
      setMessage(t('Private common-area evidence uploaded.'));
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t('The upload failed.'),
      );
    }
  }

  return (
    <div className="grid gap-space-3">
      {permit.inspections.length ? (
        permit.inspections.map((inspection) => (
          <div
            className="grid gap-space-2 rounded-md border border-rule p-space-3"
            key={inspection.id}
          >
            <p className="text-body-strong">
              {t(inspection.phase)} · {t(inspection.result)}
            </p>
            <p className="text-body">{inspection.notes}</p>
            {inspection.evidence_path ? (
              <TenancyDocumentLink
                label={t('Inspection Evidence')}
                path={inspection.evidence_path}
                request={request}
              />
            ) : null}
          </div>
        ))
      ) : (
        <p className="text-caption text-ink-muted">
          {t('No common-area inspection has been recorded.')}
        </p>
      )}
      {canInspect ? (
        <ModuleActionForm
          action={recordTenancyPermitInspectionAction}
          idempotent
          submitDisabled={result !== 'not_started' && !path}
          submitLabel={t('Record Inspection')}
          input={(form, clientRequestId) =>
            permitInspectionInputSchema.parse({
              permitId: permit.id,
              phase,
              result,
              notes: form.get('notes'),
              evidencePath: result === 'not_started' ? null : path,
              assignedMembershipId: assignedId || null,
              clientRequestId,
            })
          }
        >
          <SelectInput
            id={`${id}-phase`}
            label={t('Inspection Phase')}
            onChange={(event) =>
              setPhase(
                event.currentTarget.value as 'before' | 'after' | 'recheck',
              )
            }
            options={[
              { value: 'before', label: t('Before Work') },
              { value: 'after', label: t('After Work') },
              { value: 'recheck', label: t('Corrective Recheck') },
            ]}
            value={phase}
          />
          <SelectInput
            id={`${id}-result`}
            label={t('Result')}
            onChange={(event) =>
              setResult(
                event.currentTarget.value as 'passed' | 'issue' | 'not_started',
              )
            }
            options={[
              { value: 'not_started', label: t('Not Started / Assignment') },
              { value: 'passed', label: t('Passed') },
              { value: 'issue', label: t('Issue Found') },
            ]}
            value={result}
          />
          {supervisors.length ? (
            <SelectInput
              id={`${id}-supervisor`}
              label={t('Assigned Supervisor')}
              onChange={(event) => setAssignedId(event.currentTarget.value)}
              options={supervisors.map((supervisor) => ({
                value: supervisor.membership_id,
                label: supervisor.name,
              }))}
              value={assignedId}
            />
          ) : null}
          <TextInput
            id={`${id}-notes`}
            label={t('Private Common-area Findings')}
            maxLength={2000}
            name="notes"
            required
          />
          <FileUpload
            acceptedTypes={FILE_CONTENT_TYPES}
            files={files}
            helpText={t(
              'Private common-area evidence only. PDF, JPG or PNG, up to 5 MiB.',
            )}
            id={`${id}-file`}
            label={t('Inspection Evidence')}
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
          <Banner tone="neutral">
            {t(
              'A failed or not-started before-check blocks permit approval. It never becomes an automatic work closure.',
            )}
          </Banner>
        </ModuleActionForm>
      ) : null}
    </div>
  );
}
