// Preview the shared Holo app frame for browser and responsive checks.
'use client';

import { normalizeRoleNavigation } from '@/components/app-shells';
import { LanguageProvider, useLanguage } from '@/components/language-provider';
import { SideNavigation } from '@/components/shell-navigation';
import {
  DeveloperShell,
  GuardShell,
  HousekeepingShell,
  ResidentShell,
} from '@/components/shell-views';
import { Card } from '@/components/ui/record-display';
import { getRoleNavigation, type ModuleKey } from '@/core/modules';
import { CallGate } from '@/modules/guards/components/call-gate';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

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

function NavigationFixture({ role }: { role: 'admin' | 'committee' }) {
  const { locale, translate } = useLanguage();
  const [pathname, setPathname] = useState('/admin');
  const [collapsed, setCollapsed] = useState(false);
  const items = normalizeRoleNavigation(
    getRoleNavigation([role], modules),
    role,
    translate,
  );
  return (
    <div className="min-h-dvh bg-paper text-ink" lang={locale}>
      <SideNavigation
        collapsed={collapsed}
        items={items}
        onToggle={() => setCollapsed((value) => !value)}
        pathname={pathname}
        translate={translate}
      />
      <main className="grid gap-space-4 p-space-5 medium:ml-64">
        <h1 className="text-title">Sidebar group preview</h1>
        <p>Synthetic navigation only; no society data is accessed.</p>
        <p>Current synthetic route: {pathname}</p>
        <div className="flex flex-wrap gap-space-2">
          {[
            ['Show Dashboard', '/admin'],
            ['Show Billing', '/admin/billing'],
            ['Show Today group', '/admin/groups/today'],
          ].map(([label, href]) => (
            <button
              className="min-h-12 rounded-md border border-rule-strong px-space-4 focus-visible:outline-2 focus-visible:outline-focus"
              key={href}
              onClick={() => setPathname(href)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      </main>
    </div>
  );
}

function Fixture() {
  const params = useSearchParams();
  if (params.get('view') === 'navigation') {
    return (
      <LanguageProvider
        initialLocale={params.get('locale') === 'hi' ? 'hi' : 'en'}
        mode="device"
      >
        <NavigationFixture
          role={params.get('role') === 'committee' ? 'committee' : 'admin'}
        />
      </LanguageProvider>
    );
  }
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
