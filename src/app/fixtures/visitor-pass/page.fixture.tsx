// Exercise guest-pass sharing with synthetic data and an in-memory audit.
'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { LanguageProvider } from '@/components/language-provider';
import { GuestPassShare } from '@/modules/visitor/components/guest-pass-share';
import type { GuestPassShareChannel } from '@/modules/visitor/components/guest-pass-share';
import { Banner } from '@/components/ui/feedback';
import { CallGate } from '@/modules/guards/components/call-gate';

const qrCode =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function Fixture() {
  const params = useSearchParams();
  const [channels, setChannels] = useState<GuestPassShareChannel[]>([]);
  const action = async (formData: FormData) => {
    const channel = formData.get('channel');
    if (
      channel === 'share_sheet' ||
      channel === 'copy' ||
      channel === 'whatsapp' ||
      channel === 'email'
    ) {
      setChannels((current) => [...current, channel]);
    }
    return {
      ok: true as const,
      data: { approval_id: 'f3bda3d7-1ce6-4b4f-a3cf-26f5cb7af85f' },
    };
  };

  return (
    <LanguageProvider
      initialLocale={params.get('locale') === 'hi' ? 'hi' : 'en'}
      mode="device"
    >
      <main className="mx-auto grid min-h-dvh w-full max-w-phone gap-space-5 px-space-4 py-space-6">
        <header className="flex flex-wrap items-start justify-between gap-space-3">
          <div className="grid gap-space-2">
            <h1 className="text-title font-semibold">Guest pass fixture</h1>
            <p className="text-body text-ink-muted">
              Synthetic share-sheet, clipboard and fallback states.
            </p>
          </div>
          <CallGate
            contacts={[
              { label: 'Main gate', phone: '+91 98765 43210', sort_order: 0 },
              { label: 'Back gate', phone: '080-2345 6789', sort_order: 1 },
            ]}
          />
        </header>
        <Banner tone="info">No real visitor or society data.</Banner>
        <GuestPassShare
          action={action}
          details={{
            id: 'f3bda3d7-1ce6-4b4f-a3cf-26f5cb7af85f',
            code: '123456',
            societyName: 'Green Meadows Residency',
            timezone: 'Asia/Kolkata',
            validFrom: '2026-12-02T04:30:00.000Z',
            validTo: '2026-12-02T15:30:00.000Z',
            visitorName: 'Aarav Mehta',
          }}
          qrCode={qrCode}
        />
        <output aria-label="Recorded share channels">
          {channels.join(', ')}
        </output>
      </main>
    </LanguageProvider>
  );
}

export default function VisitorPassFixturePage() {
  return <Fixture />;
}
