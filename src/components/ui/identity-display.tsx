// Shared status, identity and record display components.
'use client';

import Image from 'next/image';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Button } from './button';
import { Toast } from './feedback';
import { useUiTranslator } from './language';

type AvatarProps = {
  name: string;
  photoUrl?: string;
  size?: 'default' | 'guard';
  unit?: string;
};

type TimelineProps = {
  events: readonly TimelineEvent[];
  now: string;
};

type CodeDisplayProps = {
  onCopy?: () => boolean | void | Promise<boolean | void>;
  label: string;
  onShare?: () => void;
  qrCode?: ReactNode;
  shareLoading?: boolean;
  singleUse?: boolean;
  validity?: ReactNode;
  value: string;
};

export function AvatarMark({
  name,
  photoUrl,
  size,
}: {
  name: string;
  photoUrl?: string;
  size: 'default' | 'guard';
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();
  const sizeClasses =
    size === 'guard' ? 'size-24 text-title' : 'size-10 text-body-strong';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-neutral-tint text-neutral ${sizeClasses}`}
    >
      {photoUrl && !imageFailed ? (
        <Image
          alt=""
          className="size-full object-cover"
          height={size === 'guard' ? 96 : 40}
          onError={() => setImageFailed(true)}
          src={photoUrl}
          unoptimized
          width={size === 'guard' ? 96 : 40}
        />
      ) : (
        initials || '?'
      )}
    </span>
  );
}

export function Avatar({
  name,
  photoUrl,
  size = 'default',
  unit,
}: AvatarProps) {
  return (
    <div className="inline-flex min-w-0 items-center gap-space-3">
      <AvatarMark key={photoUrl} name={name} photoUrl={photoUrl} size={size} />
      <span className="min-w-0">
        <span className="block break-words text-body-strong">{name}</span>
        {unit ? (
          <span className="block break-words text-caption text-ink-muted">
            {unit}
          </span>
        ) : null}
      </span>
    </div>
  );
}

export type TimelineEvent = {
  action: ReactNode;
  actor: string;
  at: string;
  id: string;
  reason?: ReactNode;
};

export function formatRelativeTime(
  date: Date,
  now: number,
  locale: 'en' | 'hi' | null,
  translate: (source: string) => string,
) {
  const differenceSeconds = Math.round((date.getTime() - now) / 1000);
  const absoluteSeconds = Math.abs(differenceSeconds);
  if (absoluteSeconds < 60) {
    return translate(
      differenceSeconds > 0 ? 'in less than a minute' : 'just now',
    );
  }
  const unit =
    absoluteSeconds < 60 * 60
      ? 'minute'
      : absoluteSeconds < 24 * 60 * 60
        ? 'hour'
        : 'day';
  const divisor =
    unit === 'minute' ? 60 : unit === 'hour' ? 60 * 60 : 24 * 60 * 60;
  const value = Math.round(differenceSeconds / divisor);
  return new Intl.RelativeTimeFormat(locale === 'hi' ? 'hi-IN' : undefined, {
    numeric: 'auto',
    ...(locale === 'hi' ? { numberingSystem: 'latn' } : {}),
  }).format(value, unit);
}

export function Timeline({ events, now }: TimelineProps) {
  const { locale, translate } = useUiTranslator();
  const nowTimestamp = new Date(now).getTime();

  return (
    <ol className="grid">
      {events.map((event, index) => {
        const date = new Date(event.at);
        const formatLocale = locale === 'hi' ? 'hi-IN' : undefined;
        const absolute = new Intl.DateTimeFormat(formatLocale, {
          dateStyle: 'medium',
          timeStyle: 'short',
          ...(locale === 'hi'
            ? { hourCycle: 'h12' as const, numberingSystem: 'latn' as const }
            : {}),
        }).format(date);
        const withinDay =
          Math.abs(nowTimestamp - date.getTime()) < 24 * 60 * 60 * 1000;

        return (
          <li
            className="relative grid grid-cols-[1rem_minmax(0,1fr)] gap-space-3 pb-space-4 last:pb-0"
            key={event.id}
          >
            <span aria-hidden="true" className="relative flex justify-center">
              <span className="mt-1 size-2 rounded-full bg-brand" />
              {index < events.length - 1 ? (
                <span className="absolute bottom-0 top-3 w-px bg-rule" />
              ) : null}
            </span>
            <div className="min-w-0">
              <p className="text-body">
                <span className="font-semibold">{event.actor}</span>{' '}
                {event.action}
              </p>
              {event.reason ? (
                <p className="mt-space-1 text-caption text-ink-muted">
                  {event.reason}
                </p>
              ) : null}
              <time
                aria-label={`${withinDay ? formatRelativeTime(date, nowTimestamp, locale, translate) : absolute}; ${absolute}`}
                className="mt-space-1 inline-block text-caption text-ink-muted"
                dateTime={event.at}
                suppressHydrationWarning
                tabIndex={0}
                title={absolute}
              >
                {withinDay
                  ? formatRelativeTime(date, nowTimestamp, locale, translate)
                  : absolute}
              </time>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function CodeDisplay({
  label,
  onCopy,
  onShare,
  qrCode,
  shareLoading = false,
  singleUse = false,
  validity,
  value,
}: CodeDisplayProps) {
  const { translate } = useUiTranslator();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  async function copyCode() {
    try {
      const copiedByOwner = onCopy ? await onCopy() : undefined;
      if (onCopy && copiedByOwner === false) return;
      if (!onCopy) await navigator.clipboard.writeText(value);
      setCopied(true);
      setCopyError(null);
    } catch {
      setCopied(false);
      setCopyError(
        translate('Could not copy. Select and copy the code manually.'),
      );
    }
  }

  return (
    <section className="grid gap-space-3 rounded-lg border border-rule bg-surface p-space-4 shadow-card medium:p-space-5">
      <p className="text-caption text-ink-muted">{label}</p>
      <div className="flex flex-col items-start gap-space-4 medium:flex-row medium:items-center">
        {qrCode ? <div className="shrink-0">{qrCode}</div> : null}
        <div className="grid min-w-0 gap-space-3">
          <code
            className={`inline-block w-fit rounded-sm bg-surface-sunken px-space-3 py-space-2 font-mono tabular-nums ${qrCode ? 'text-display tracking-widest' : 'text-code'}`}
          >
            {value}
          </code>
          <div className="flex flex-wrap gap-space-2">
            <Button onClick={copyCode} variant="secondary">
              {translate('Copy')}
            </Button>
            {onShare ? (
              <Button
                loading={shareLoading}
                onClick={onShare}
                variant="secondary"
              >
                {translate('Share')}
              </Button>
            ) : null}
          </div>
          {validity ? (
            <p className="text-caption text-ink-muted">{validity}</p>
          ) : null}
          {singleUse ? (
            <p className="text-caption text-ink-muted">
              {translate('Single use')}
            </p>
          ) : null}
          {copyError ? (
            <p className="text-caption text-danger" role="alert">
              {copyError}
            </p>
          ) : null}
        </div>
      </div>
      {copied ? (
        <Toast
          message={translate('Copied')}
          onDismiss={() => setCopied(false)}
        />
      ) : null}
    </section>
  );
}
