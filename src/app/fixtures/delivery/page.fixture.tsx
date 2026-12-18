// Exercise the P70 guard and household parcel states with synthetic in-memory data.
'use client';

import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';
import { useEffect, useState } from 'react';

export default function DeliveryCustodyFixturePage() {
  const [verified, setVerified] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const [share, setShare] = useState('');
  const [locale, setLocale] = useState<'en' | 'hi'>('en');
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('locale') === 'hi') {
      queueMicrotask(() => setLocale('hi'));
    }
  }, []);
  const t = (source: string) => translateMessage(locale, source);
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-content-default gap-space-5 px-space-4 py-space-6">
      <header>
        <h1 className="text-title font-semibold">{t('Parcel Custody')}</h1>
        <p className="text-body text-ink-muted">
          Synthetic in-memory P70 states. Nothing is saved.
        </p>
      </header>
      <Card
        description="Name-only identification shows counts, never named arrivals."
        title={t('Shift Briefing')}
      >
        <dl className="grid grid-cols-2 gap-space-3">
          <div>
            <dt className="text-caption text-ink-muted">Expected Now</dt>
            <dd className="text-heading font-semibold">2</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">Parcels Waiting</dt>
            <dd className="text-heading font-semibold">1</dd>
          </div>
        </dl>
      </Card>
      <Card
        description="Keep the parcel at the desk until the saved confirmation appears."
        title="Guard Pickup"
      >
        {!verified ? (
          <form
            className="grid gap-space-3 sm:grid-cols-3"
            onSubmit={(event) => {
              event.preventDefault();
              setVerified(true);
            }}
          >
            <label className="grid gap-space-1">
              Desk
              <select
                className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                defaultValue="main"
              >
                <option value="main">Main Gate</option>
              </select>
            </label>
            <label className="grid gap-space-1">
              Flat
              <select
                className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                defaultValue="a101"
              >
                <option value="a101">A · 101</option>
              </select>
            </label>
            <label className="grid gap-space-1">
              Six-Digit Pickup Number
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                defaultValue="001204"
                inputMode="numeric"
                maxLength={6}
                pattern="[0-9]{6}"
              />
            </label>
            <button
              className="min-h-14 rounded-md bg-brand px-space-4 font-semibold text-white sm:col-span-3 sm:w-fit"
              type="submit"
            >
              {t('Verify Package')}
            </button>
          </form>
        ) : (
          <form
            className="grid gap-space-3"
            onSubmit={(event) => {
              event.preventDefault();
              setRecorded(true);
            }}
          >
            <p className="font-semibold">Physical Reference: REF-101</p>
            <p className="text-caption text-ink-muted">
              Confirmation expires in two minutes.
            </p>
            <label className="flex min-h-12 items-center gap-space-2">
              <input required type="checkbox" />I checked the physical reference
              on this package
            </label>
            <label className="flex min-h-12 items-center gap-space-2">
              <input required name="collector" type="radio" />
              Synthetic Resident
            </label>
            <button
              className="min-h-14 w-fit rounded-md bg-brand px-space-4 font-semibold text-white"
              type="submit"
            >
              Confirm One Handoff
            </button>
            {recorded ? (
              <p aria-live="polite" className="font-semibold" role="status">
                Handoff saved. Hand over now.
              </p>
            ) : null}
          </form>
        )}
      </Card>
      <Card
        description="A number is shared only during an explicit helper window."
        title={t('Household Package')}
      >
        <p className="font-mono text-heading font-semibold tracking-[0.24em]">
          001 204
        </p>
        <p className="text-caption text-ink-muted">
          Forwarded copies work until replacement and cannot be recalled.
        </p>
        <button
          className="mt-space-3 min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
          onClick={() => setShare('Pickup details copied.')}
          type="button"
        >
          {t('Share Pickup Number')}
        </button>
        <p aria-live="polite" className="text-caption" role="status">
          {share}
        </p>
      </Card>
    </main>
  );
}
