// Upload and privately view Duty proof without exposing a reusable storage URL.
'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import {
  prepareDutyProofAction,
  verifyDutyProofAction,
} from '@/app/duties/actions';
import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import { FileUpload, type UploadFile } from '@/components/ui/file-upload';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import type { DutyDetail } from '@/core/duties/schemas';

function actionForm(input: unknown) {
  const form = new FormData();
  form.set('input', JSON.stringify(input));
  return form;
}

export function DutyProof({
  detail,
  submissionRequestId,
}: {
  detail: DutyDetail;
  submissionRequestId: string;
}) {
  const { translate: t } = useUiTranslator();
  const [files, setFiles] = useState<readonly UploadFile[]>([]);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [viewPin, setViewPin] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewType, setPreviewType] = useState('');
  const preparationIds = useRef(new Map<string, string>());

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  function upload(selected: UploadFile) {
    startTransition(async () => {
      setError(null);
      const preparationRequestId =
        preparationIds.current.get(selected.id) ?? crypto.randomUUID();
      preparationIds.current.set(selected.id, preparationRequestId);
      const prepared = await prepareDutyProofAction(
        actionForm({
          occurrenceId: detail.id,
          contentType: selected.file.type,
          sizeBytes: selected.file.size,
          submissionRequestId,
          preparationRequestId,
        }),
      );
      if (!prepared.ok || !prepared.data) {
        setError(
          prepared.ok ? t('Could not prepare proof.') : prepared.message,
        );
        return;
      }
      const uploadResponse = await fetch(prepared.data.signedUrl, {
        method: 'PUT',
        body: selected.file,
        headers: { 'content-type': selected.file.type },
      });
      if (!uploadResponse.ok) {
        setError(t('Proof upload failed. Select the file and try again.'));
        return;
      }
      const verified = await verifyDutyProofAction(
        actionForm({ fileId: prepared.data.id }),
      );
      if (!verified.ok) setError(verified.message);
    });
  }

  async function view(fileId: string) {
    setError(null);
    const response = await fetch('/api/duties/proof', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fileId, pin: viewPin || null }),
    });
    if (!response.ok) {
      const body = (await response.json()) as { error?: { message?: string } };
      setError(body.error?.message ?? t('Could not open this proof.'));
      return;
    }
    const blob = await response.blob();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewType(blob.type);
    setPreviewUrl(URL.createObjectURL(blob));
  }

  return (
    <section className="grid gap-space-4">
      <h2 className="text-body-strong">{t('Proof')}</h2>
      {detail.series.proof_rule !== 'none' && detail.can_work ? (
        <FileUpload
          capturePhoto
          files={files}
          id="duty-proof-upload"
          label={t('Add Proof')}
          maxFiles={3}
          onFilesChange={(next) => {
            setFiles(next);
            const latest = next.at(-1);
            if (latest && latest.id !== files.at(-1)?.id) upload(latest);
          }}
        />
      ) : null}
      {pending ? <Banner tone="info">{t('Uploading proof…')}</Banner> : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {detail.files.length ? (
        <div className="grid gap-space-3">
          <TextInput
            id="duty-view-pin"
            label={t('Fresh PIN for shared guard files')}
            maxLength={6}
            inputMode="numeric"
            type="password"
            value={viewPin}
            onChange={(event) => setViewPin(event.target.value)}
          />
          {detail.files.map((file) => (
            <div
              className="flex items-center justify-between gap-space-3"
              key={file.id}
            >
              <span className="text-caption text-ink-muted">
                {file.content_type} · {file.size_bytes} {t('bytes')}
              </span>
              <Button
                disabled={!file.verified || file.expired || file.deleted}
                type="button"
                onClick={() => void view(file.id)}
                variant="secondary"
              >
                {file.expired ? t('Proof expired') : t('View')}
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-caption text-ink-muted">
          {detail.series.proof_rule === 'required'
            ? t('At least one proof file is required.')
            : t('No proof files attached.')}
        </p>
      )}
      {previewUrl ? (
        previewType.startsWith('image/') ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt={t('Duty proof')}
            className="max-h-96 w-full object-contain"
            src={previewUrl}
          />
        ) : (
          <iframe
            className="h-96 w-full"
            src={previewUrl}
            title={t('Duty proof')}
          />
        )
      ) : null}
    </section>
  );
}
