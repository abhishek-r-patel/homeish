// Preview the shared Holo app frame for browser and responsive checks.
'use client';

import { LanguageProvider } from '@/components/language-provider';
import {
  DeveloperShell,
  GuardShell,
  HousekeepingShell,
  ResidentShell,
} from '@/components/shell-views';
import { Card } from '@/components/ui/record-display';
import type { ModuleKey } from '@/core/modules';
import { CallGate } from '@/modules/guards/components/call-gate';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

const modules: ModuleKey[] = [
  'core',
  'visitor',
  'delivery',
  'billing',
  'service_request',
];
const place = {
  societyId: 'c0d55fc3-0751-4b79-86c1-5b3e25942392',
  societyName: 'Green Meadows',
  href: '/home',
  label: 'Flat A-101',
  unitId: 'a0d55fc3-0751-4b79-86c1-5b3e25942392',
};
const contact = {
  name: 'Green Meadows',
  address: '12 Lake View Road',
  city: 'Bengaluru',
  contactEmail: 'office@example.test',
  contactPhone: '+91 90000 00000',
};

function Fixture() {
  const params = useSearchParams();
  if (params.get('role') === 'developer') {
    return (
      <DeveloperShell>
        <div className="grid gap-space-4">
          <section className="holo-surface-teal rounded-lg p-space-5">
            <div className="relative z-10 grid gap-space-2">
              <h1 className="text-title font-semibold">Societies</h1>
              <p>Synthetic platform content for shell checks.</p>
            </div>
          </section>
          <Card title="Developer frame">
            Synthetic platform controls for the teal console.
          </Card>
        </div>
      </DeveloperShell>
    );
  }
  if (params.get('role') === 'guard') {
    return (
      <LanguageProvider initialLocale="en" mode="device">
        <GuardShell enabledModules={modules}>
          <section className="grid min-w-0 gap-space-4">
            <h1 className="text-heading font-semibold">Gate home</h1>
            <Card title="Visitors">Synthetic gate action.</Card>
          </section>
        </GuardShell>
      </LanguageProvider>
    );
  }
  if (params.get('role') === 'housekeeping') {
    return (
      <LanguageProvider initialLocale="en" mode="device">
        <HousekeepingShell enabledModules={modules} societyContact={contact}>
          <section className="grid min-w-0 gap-space-4">
            <h1 className="text-heading font-semibold">Today’s work</h1>
            <CallGate
              contacts={[
                { label: 'Main gate', phone: '+91 98765 43210', sort_order: 0 },
              ]}
            />
            <Card title="Housekeeping">Synthetic inventory work.</Card>
          </section>
        </HousekeepingShell>
      </LanguageProvider>
    );
  }
  return (
    <LanguageProvider initialLocale="en" mode="device">
      <ResidentShell
        activeSocietyId={place.societyId}
        enabledModules={modules}
        places={[place]}
        societies={[{ id: place.societyId, name: place.societyName }]}
        societyContact={params.get('contact') === 'missing' ? null : contact}
      >
        <Card title="Resident frame">
          Synthetic society content for shell checks.
        </Card>
      </ResidentShell>
    </LanguageProvider>
  );
}

export default function AppShellFixturePage() {
  return (
    <Suspense>
      <Fixture />
    </Suspense>
  );
}
