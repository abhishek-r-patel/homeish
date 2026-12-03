// Handle private vendor file uploads and short-lived download links.
'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { z } from 'zod';
import type { ServerActionResult } from '@/core/actions/server-action';
import { publicEnvironment } from '@/core/config/public-env';
import { FILE_CONTENT_TYPES, MAX_FILE_BYTES } from '@/core/files/constraints';
import {
  VENDOR_FILE_PATH_PATTERN,
  vendorFileContentTypeSchema,
  vendorFilePathSchema,
} from '@/modules/vendor/schemas/common';
import { Button } from '@/components/ui/button';
import { FileUpload, type UploadFile } from '@/components/ui/file-upload';
import { useUiTranslator } from '@/components/ui/language';
import type { FileLink, PrepareUpload } from './shared';

const uploadResult = z.object({
  path: vendorFilePathSchema,
  signedUrl: z.url(),
});
const linkResult = z.object({
  signedUrl: z.url(),
  expiresIn: z.number().int().min(1).max(300),
  fileName: z.string().min(1),
});

/** Accept only Supabase storage links for a valid private vendor file path. */
export function vendorStorageUrl(value: string, path?: string): string {
  let url: URL;
  let objectPath: string;
  try {
    url = new URL(value);
    objectPath = decodeURIComponent(url.pathname);
  } catch {
    throw new Error(
      'The private file link is invalid. Nothing was sent; refresh and retry.',
    );
  }
  const configured = new URL(publicEnvironment.NEXT_PUBLIC_SUPABASE_URL);
  const prefix = `${configured.pathname.replace(/\/$/, '')}/storage/v1/object/${
    path !== undefined ? 'upload/sign' : 'sign'
  }/vendor-files/`;
  const remainder = objectPath.startsWith(prefix)
    ? objectPath.slice(prefix.length)
    : null;
  if (
    url.origin !== configured.origin ||
    remainder === null ||
    !VENDOR_FILE_PATH_PATTERN.test(remainder) ||
    (path !== undefined && remainder !== path)
  ) {
    throw new Error(
      'The private file link is invalid. Nothing was sent; refresh and retry.',
    );
  }
  return url.href;
}

export function vendorActionInput(value: unknown) {
  const form = new FormData();
  form.set('input', JSON.stringify(value));
  return form;
}

function failureText(result: Extract<ServerActionResult, { ok: false }>) {
  return `${result.message}${result.referenceId ? ` Reference: ${result.referenceId}` : ''}`;
}

export function VendorFilePicker({
  label,
  prepareUpload,
  request = fetch,
  onChange,
}: {
  label: string;
  prepareUpload: PrepareUpload;
  request?: typeof fetch;
  onChange: (path: string | null) => void;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  const id = useId();
  const current = useRef<AbortController | null>(null);
  const [files, setFiles] = useState<readonly UploadFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(
    () => () => {
      const active = current.current;
      current.current = null;
      active?.abort();
    },
    [],
  );

  async function upload(selected: UploadFile) {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setFiles([{ file: selected.file, id: selected.id }]);
    setUploading(true);
    onChange(null);
    setMessage('Uploading privately.');
    const timeout = window.setTimeout(() => controller.abort(), 60_000);
    try {
      const file = selected.file;
      const contentType = vendorFileContentTypeSchema.safeParse(file.type);
      if (!contentType.success || file.size < 1 || file.size > MAX_FILE_BYTES) {
        throw new Error('Choose a non-empty PDF, JPG or PNG up to 5 MB.');
      }
      const prepared = await prepareUpload(
        vendorActionInput({
          contentType: contentType.data,
          sizeBytes: file.size,
        }),
      );
      if (!prepared.ok) throw new Error(failureText(prepared));
      const target = uploadResult.safeParse(prepared.data);
      if (!target.success) {
        throw new Error('The upload could not be prepared. Retry.');
      }
      if (current.current !== controller || controller.signal.aborted) return;
      const stored = await request(
        vendorStorageUrl(target.data.signedUrl, target.data.path),
        {
          method: 'PUT',
          headers: {
            'content-type': contentType.data,
            'x-upsert': 'false',
            'cache-control': 'max-age=3600',
          },
          body: file,
          signal: controller.signal,
          redirect: 'error',
        },
      );
      if (!stored.ok) {
        throw new Error('The file could not be uploaded. Retry.');
      }
      if (current.current !== controller) return;
      onChange(target.data.path);
      setMessage('Uploaded privately. Save below to attach it.');
    } catch (error) {
      if (current.current !== controller) return;
      setFiles([
        {
          ...selected,
          error: controller.signal.aborted
            ? t('The upload timed out. Retry.')
            : error instanceof Error
              ? translateFeedback(error.message)
              : t('The upload failed. Retry.'),
        },
      ]);
      setMessage(null);
    } finally {
      window.clearTimeout(timeout);
      if (current.current === controller) {
        current.current = null;
        setUploading(false);
      }
    }
  }

  return (
    <div className="grid gap-space-2">
      <input type="hidden" name="uploadPending" value={String(uploading)} />
      <FileUpload
        id={id}
        label={label}
        acceptedTypes={FILE_CONTENT_TYPES}
        maxFileBytes={MAX_FILE_BYTES}
        maxFiles={1}
        files={files}
        helpText={t('PDF, JPG or PNG, up to 5 MB. Stored privately.')}
        onRetry={(file) => void upload(file)}
        onFilesChange={(next) => {
          if (next.length > 0) void upload(next[0]!);
          else {
            current.current?.abort();
            current.current = null;
            setFiles([]);
            setUploading(false);
            onChange(null);
            setMessage('File removed.');
          }
        }}
      />
      {message ? (
        <p role="status" className="text-caption text-ink-muted">
          {t(message)}
        </p>
      ) : null}
    </div>
  );
}

export function VendorFileLink({
  path,
  label,
  fileLink,
}: {
  path: string;
  label: string;
  fileLink: FileLink;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  const [pending, setPending] = useState(false);
  const [link, setLink] = useState<{ url: string; expiresIn: number } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!link) return;
    const timer = window.setTimeout(() => {
      setLink(null);
      setMessage('The private link expired. Request a new one to open it.');
    }, link.expiresIn * 1000);
    return () => window.clearTimeout(timer);
  }, [link]);

  async function prepare() {
    setPending(true);
    setError(null);
    setLink(null);
    setMessage(null);
    try {
      const result = await fileLink(vendorActionInput({ path }));
      if (!result.ok) throw new Error(failureText(result));
      const parsed = linkResult.safeParse(result.data);
      if (!parsed.success) throw new Error('Could not open this file. Retry.');
      const data = parsed.data;
      setLink({
        url: vendorStorageUrl(data.signedUrl),
        expiresIn: data.expiresIn,
      });
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'Could not open this file. Retry.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-space-2">
      <Button
        variant="secondary"
        loading={pending}
        onClick={() => void prepare()}
      >
        {t(link ? 'Refresh link: {label}' : 'Get {label}', { label })}
      </Button>
      {link ? (
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
        >
          {t('Download {label} (private link, valid for five minutes)', {
            label,
          })}
        </a>
      ) : null}
      {error ? (
        <p role="alert" className="text-caption text-danger">
          {translateFeedback(error)}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="text-caption text-ink-muted">
          {t(message)}
        </p>
      ) : null}
    </div>
  );
}
