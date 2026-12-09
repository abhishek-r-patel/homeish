// Show a safe fallback and request a server-side reference ID for client errors.
'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createRequestId } from '@/core/errors';
import { useUiTranslator } from '@/components/ui/language';
import { Toast } from '@/components/ui/feedback';

function getReferenceId(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('data' in value)) {
    return null;
  }
  const data = value.data;
  if (typeof data !== 'object' || data === null || !('referenceId' in data)) {
    return null;
  }
  const referenceId = data.referenceId;
  return typeof referenceId === 'string' &&
    /^ERR-[A-F0-9]{10}$/.test(referenceId)
    ? referenceId
    : null;
}

export default function AppErrorBoundary({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { translate: t } = useUiTranslator();
  const pathname = usePathname();
  const reportedError = useRef<Error | null>(null);
  const [referenceId, setReferenceId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const canReport =
    pathname !== '/' &&
    !pathname.startsWith('/privacy') &&
    pathname !== '/help-centre' &&
    !pathname.startsWith('/help-centre/') &&
    !pathname.startsWith('/login') &&
    !pathname.startsWith('/guard') &&
    !pathname.startsWith('/developer');

  useEffect(() => {
    if (reportedError.current === error) {
      return;
    }
    reportedError.current = error;
    setReferenceId(null);

    async function reportError() {
      try {
        const response = await fetch('/api/client-errors', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-request-id': createRequestId(),
          },
          body: JSON.stringify({
            message: error.message,
            stack: error.stack,
            route: window.location.pathname,
            device: {
              userAgent: navigator.userAgent,
              platform: navigator.platform,
            },
          }),
          cache: 'no-store',
        });
        if (!response.ok) {
          console.error('Homeish client error report failed.', {
            status: response.status,
          });
          return;
        }
        setReferenceId(getReferenceId(await response.json()));
      } catch {
        console.error('Homeish client error report failed.');
      }
    }

    void reportError();
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-content-narrow flex-col items-start justify-center gap-space-4 px-space-4 text-ink">
      <h1 className="text-title font-semibold">{t('Something Went Wrong')}</h1>
      <p className="text-ink-muted">
        {t('We could not complete that request. Please try again.')}
      </p>
      {referenceId && (
        <div className="flex flex-wrap items-center gap-space-2 text-body">
          <p role="status">
            {t('Reference ID: ')}
            <code>{referenceId}</code>
          </p>
          <button
            className="min-h-12 rounded-md border border-rule-strong px-space-3 text-body-strong"
            onClick={() => {
              void navigator.clipboard
                .writeText(referenceId)
                .then(() => {
                  setCopyError(false);
                  setCopied(true);
                })
                .catch(() => {
                  setCopied(false);
                  setCopyError(true);
                });
            }}
            type="button"
          >
            {t('Copy')}
          </button>
          {canReport ? (
            <Link
              className="inline-flex min-h-12 items-center rounded-md border border-brand px-space-3 text-body-strong text-brand"
              href={`/support?reference=${encodeURIComponent(referenceId)}`}
            >
              Report this problem
            </Link>
          ) : null}
        </div>
      )}
      {copyError ? (
        <p className="text-caption text-danger" role="alert">
          {t('Could not copy. Select and copy the code manually.')}
        </p>
      ) : null}
      <button
        className="min-h-12 rounded-md bg-brand px-space-4 text-white"
        onClick={() => retry()}
        type="button"
      >
        {t('Try Again')}
      </button>
      {copied ? (
        <Toast message={t('Copied')} onDismiss={() => setCopied(false)} />
      ) : null}
    </main>
  );
}
