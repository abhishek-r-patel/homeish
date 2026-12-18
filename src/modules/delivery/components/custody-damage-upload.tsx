// Upload package-only damage proof and keep approval blocked until attachment.
'use client';

import { attachDeliveryDamageAction } from '@/app/(guard)/guard/deliveries/actions';
import { useUiTranslator } from '@/components/ui/language';
import { publicEnvironment } from '@/core/config/public-env';
import { useState, useTransition } from 'react';

export function CustodyDamageUpload({
  entryId,
  version,
}: {
  entryId: string;
  version: number;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  const [upload, setUpload] = useState<{
    path: string;
    contentType: string;
    sizeBytes: number;
  } | null>(null);
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();

  async function choose(file: File) {
    setMessage('');
    setUpload(null);
    startTransition(async () => {
      try {
        const issue = await fetch('/api/deliveries/damage', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            operation: 'issue',
            entryId,
            contentType: file.type,
            sizeBytes: file.size,
          }),
        });
        const envelope = (await issue.json()) as {
          ok: boolean;
          data?: { path?: string; signedUrl?: string };
        };
        if (
          !issue.ok ||
          !envelope.ok ||
          !envelope.data?.path ||
          !envelope.data.signedUrl
        ) {
          throw new Error('The damage upload link could not be issued.');
        }
        if (
          new URL(envelope.data.signedUrl).origin !==
          new URL(publicEnvironment.NEXT_PUBLIC_SUPABASE_URL).origin
        ) {
          throw new Error('The damage upload link is invalid.');
        }
        const put = await fetch(envelope.data.signedUrl, {
          method: 'PUT',
          headers: {
            'cache-control': 'max-age=3600',
            'content-type': file.type,
            'x-upsert': 'false',
          },
          body: file,
        });
        if (!put.ok) throw new Error('The damage photo could not be uploaded.');
        setUpload({
          path: envelope.data.path,
          contentType: file.type,
          sizeBytes: file.size,
        });
        setMessage('Damage photo ready. Review the package, then send it.');
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : 'The damage photo could not be uploaded.',
        );
      }
    });
  }

  function attach() {
    if (!upload) return;
    const formData = new FormData();
    formData.set('entryId', entryId);
    formData.set('path', upload.path);
    formData.set('contentType', upload.contentType);
    formData.set('sizeBytes', String(upload.sizeBytes));
    formData.set('expectedVersion', String(version));
    startTransition(async () => {
      const result = await attachDeliveryDamageAction(formData);
      setMessage(result.message ?? 'Damage decision sent.');
      if (result.ok) setUpload(null);
    });
  }

  return (
    <details className="rounded-md border border-rule p-space-3">
      <summary className="min-h-12 cursor-pointer font-semibold">
        {t('Visible Damage')}
      </summary>
      <div className="mt-space-3 grid gap-space-2">
        <p className="text-caption text-ink-muted">
          {t(
            'Take one photo of the package only. Exclude faces, address labels and IDs.',
          )}
        </p>
        <label className="grid gap-space-1">
          {t('Package Damage Photo')}
          <input
            accept="image/jpeg,image/png"
            className="min-h-12 rounded-md border border-rule p-space-2"
            disabled={pending}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void choose(file);
            }}
            type="file"
          />
        </label>
        <button
          className="min-h-12 w-fit rounded-md border border-rule-strong px-space-4 font-semibold"
          disabled={!upload || pending}
          onClick={attach}
          type="button"
        >
          {t('Send Damage Decision')}
        </button>
        {upload ? (
          <p className="text-caption text-ink-muted">
            {t('Photo attached. It remains private.')}
          </p>
        ) : null}
        <p aria-live="polite" className="text-caption" role="status">
          {message ? translateFeedback(message) : pending ? t('Working…') : ''}
        </p>
      </div>
    </details>
  );
}
