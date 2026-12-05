// Share or copy an active resident guest pass without claiming delivery.
'use client';

import { useLanguage } from '@/components/language-provider';
import { CodeDisplay } from '@/components/ui/identity-display';
import type { ServerActionResult } from '@/core/actions/server-action';
import { createComponentTranslator } from '@/core/i18n/catalogs/hi-components';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import { linkButtonClass } from '@/modules/billing/components/styles';
import {
  buildGuestPassShareText,
  type GuestPassShareDetails,
} from '@/modules/visitor/guest-pass-share';
import Image from 'next/image';
import { useState } from 'react';

export type GuestPassShareChannel =
  'share_sheet' | 'copy' | 'whatsapp' | 'email';

export type GuestPassShareAction = (
  formData: FormData,
) => Promise<ServerActionResult<{ approval_id: string }>>;

type GuestPassShareProps = {
  action: GuestPassShareAction;
  details: GuestPassShareDetails;
  qrCode: string;
};

function qrFile(qrCode: string) {
  const match = /^data:([^;,]+);base64,(.+)$/.exec(qrCode);
  if (!match?.[1] || !match[2]) {
    throw new Error('Could not prepare the QR image.');
  }
  const bytes = Uint8Array.from(atob(match[2]), (character) =>
    character.charCodeAt(0),
  );
  return new File([bytes], 'homeish-guest-pass.png', { type: match[1] });
}

export function GuestPassShare({
  action,
  details,
  qrCode,
}: GuestPassShareProps) {
  const { locale, translate } = useLanguage();
  const t = createComponentTranslator(locale, translate);
  const [fallback, setFallback] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const text = buildGuestPassShareText(details, locale, t);
  const shareSubject = t('Guest pass for {visitor}', {
    visitor: details.visitorName,
  });
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
  const emailUrl = `mailto:?subject=${encodeURIComponent(shareSubject)}&body=${encodeURIComponent(text)}`;

  async function record(channel: GuestPassShareChannel) {
    const formData = new FormData();
    formData.set('approvalId', details.id);
    formData.set('channel', channel);
    try {
      const result = await action(formData);
      if (!result.ok) {
        setMessage(result.message);
        return false;
      }
      return true;
    } catch {
      setMessage(
        t(
          'The guest pass share could not be recorded. Reconnect before sharing again.',
        ),
      );
      return false;
    }
  }

  async function share() {
    setMessage(null);
    if (!navigator.share) {
      setFallback(true);
      return;
    }
    setPending(true);
    try {
      const base = { title: shareSubject, text };
      const file = qrFile(qrCode);
      const withQr = navigator.canShare?.({ ...base, files: [file] });
      const data = withQr ? { ...base, files: [file] } : base;
      if (!(await record('share_sheet'))) return;
      await navigator.share(data);
      setMessage(t('Share opened.'));
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setMessage(
        t(
          'The guest pass share could not be opened. Copy it or use WhatsApp or email instead.',
        ),
      );
      setFallback(true);
    } finally {
      setPending(false);
    }
  }

  async function copy() {
    setMessage(null);
    if (!(await record('copy'))) return false;
    try {
      await navigator.clipboard.writeText(text);
      setMessage(t('Copied'));
      return true;
    } catch {
      setMessage(
        t('Could not copy the guest pass. Select and copy the code manually.'),
      );
      return false;
    }
  }

  async function openFallback(
    event: React.MouseEvent<HTMLAnchorElement>,
    channel: 'whatsapp' | 'email',
    url: string,
  ) {
    event.preventDefault();
    const popup = channel === 'whatsapp' ? window.open('', '_blank') : null;
    if (popup) popup.opener = null;
    if (!(await record(channel))) {
      popup?.close();
      return;
    }
    setMessage(t('Share opened.'));
    if (popup) popup.location.href = url;
    else window.location.assign(url);
  }

  const validity = t('Valid until {date}', {
    date: formatLocalizedDateTime(new Date(details.validTo), locale, {
      timeZone: details.timezone,
    }),
  });

  return (
    <div className="grid gap-space-3">
      <CodeDisplay
        label={t('Entry Code for {visitor}', {
          visitor: details.visitorName,
        })}
        onCopy={copy}
        onShare={() => void share()}
        qrCode={
          <Image
            alt={t('QR code for the visitor entry code')}
            height={192}
            src={qrCode}
            unoptimized
            width={192}
          />
        }
        shareLoading={pending}
        singleUse
        validity={validity}
        value={details.code}
      />
      {fallback ? (
        <div
          aria-label={t('Share guest pass with')}
          className="flex flex-wrap gap-space-3"
        >
          <a
            className={linkButtonClass}
            href={whatsappUrl}
            onClick={(event) =>
              void openFallback(event, 'whatsapp', whatsappUrl)
            }
            rel="noreferrer"
            target="_blank"
          >
            {t('WhatsApp')}
          </a>
          <a
            className={linkButtonClass}
            href={emailUrl}
            onClick={(event) => void openFallback(event, 'email', emailUrl)}
          >
            {t('Email')}
          </a>
        </div>
      ) : null}
      {message ? (
        <p className="text-caption text-ink-muted" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
