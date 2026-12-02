// Exercise device-local appearance choices without account or hosted data.
'use client';

import { useSearchParams } from 'next/navigation';
import { LanguageProvider } from '@/components/language-provider';
import { ThemePreferenceControl } from '@/modules/members/components/theme-preference';
import { Banner } from '@/components/ui/feedback';

function Fixture() {
  const params = useSearchParams();
  return (
    <LanguageProvider
      initialLocale={params.get('locale') === 'hi' ? 'hi' : 'en'}
      mode="device"
    >
      <main className="mx-auto grid min-h-dvh w-full max-w-phone gap-space-5 px-space-4 py-space-6">
        <header className="grid gap-space-2">
          <h1 className="text-title font-semibold">Appearance fixture</h1>
          <p className="text-body text-ink-muted">
            Theme choices for one device only.
          </p>
        </header>
        <Banner tone="info">No account preference is read or changed.</Banner>
        <ThemePreferenceControl />
      </main>
    </LanguageProvider>
  );
}

export default function ThemeFixturePage() {
  return <Fixture />;
}
