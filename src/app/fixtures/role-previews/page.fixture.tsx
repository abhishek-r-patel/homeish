// Render role previews captured for the public website with synthetic data.
'use client';

import { LanguageProvider } from '@/components/language-provider';
import {
  AdminShell,
  CommitteeShell,
  GuardShell,
  HousekeepingShell,
  ResidentShell,
} from '@/components/shell-views';
import { ModuleIconTile } from '@/components/ui/module-icon';
import { Card, StatTile } from '@/components/ui/record-display';
import type { ModuleKey } from '@/core/modules';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

const modules: ModuleKey[] = [
  'core',
  'visitor',
  'delivery',
  'billing',
  'service_request',
  'housekeeping',
  'notice',
];

function Preview() {
  const params = useSearchParams();
  const role = params.get('role') ?? 'admin';
  const Shell =
    role === 'resident'
      ? ResidentShell
      : role === 'committee'
        ? CommitteeShell
        : role === 'guard'
          ? GuardShell
          : role === 'housekeeping'
            ? HousekeepingShell
            : AdminShell;
  const title =
    role === 'resident'
      ? 'Good morning, Maya'
      : role === 'guard'
        ? 'Good morning, Gate desk'
        : role === 'housekeeping'
          ? 'Today’s Work'
          : role === 'committee'
            ? 'Committee workspace'
            : 'Dashboard';
  const actions =
    role === 'resident'
      ? [
          { label: 'Pre-approve a Guest', moduleKey: 'visitor' as const },
          { label: 'View my bill', moduleKey: 'billing' as const },
          { label: 'Raise a Request', moduleKey: 'service_request' as const },
          { label: 'My Household', moduleKey: 'core' as const },
        ]
      : role === 'guard'
        ? [
            { label: 'Log visitor', moduleKey: 'visitor' as const },
            { label: 'Log delivery', moduleKey: 'delivery' as const },
            { label: 'Gate rounds', moduleKey: 'patrol' as const },
            { label: 'Vehicle check', moduleKey: 'parking' as const },
          ]
        : role === 'housekeeping'
          ? [
              { label: 'Record stock', moduleKey: 'housekeeping' as const },
              {
                label: 'Log issue',
                moduleKey: 'service_request' as const,
              },
              {
                label: 'View inventory',
                moduleKey: 'housekeeping' as const,
              },
              {
                label: 'Open Requests',
                moduleKey: 'service_request' as const,
              },
            ]
          : [
              { label: 'Post a Notice', moduleKey: 'notice' as const },
              { label: 'Review payments', moduleKey: 'billing' as const },
              { label: 'Generate Bills', moduleKey: 'billing' as const },
              { label: 'Add expense', moduleKey: 'expense' as const },
            ];

  return (
    <Shell
      activeSocietyId="a57ab6d1-0000-4000-8000-000000000001"
      enabledModules={modules}
    >
      <section className="grid gap-space-5">
        <header className="grid gap-space-2">
          <p className="text-caption font-semibold uppercase text-brand">
            Synthetic Homeish preview
          </p>
          <h1 className="text-display font-bold">{title}</h1>
          <p className="text-body text-ink-muted">
            Invented society data for public product screenshots.
          </p>
        </header>
        {role === 'admin' || role === 'committee' ? (
          <div className="grid grid-cols-2 gap-space-3 expanded:grid-cols-4">
            <StatTile label="Visitors Today" value="12" />
            <StatTile label="Open Requests" value="7" />
            <StatTile label="Collected This Month" value="₹4.5L" />
            <StatTile label="Outstanding" value="₹1.2L" />
          </div>
        ) : null}
        <Card title="Quick Actions">
          <div className="grid grid-cols-2 gap-space-3 expanded:grid-cols-4">
            {actions.map((action) => (
              <div
                className="grid min-h-24 content-between rounded-md border border-rule bg-surface p-space-4 font-semibold"
                key={action.label}
              >
                <ModuleIconTile moduleKey={action.moduleKey} size="sm" />
                {action.label}
              </div>
            ))}
          </div>
        </Card>
        <div className="grid gap-space-4 expanded:grid-cols-2">
          <Card title="Needs Attention">
            <ul className="grid gap-space-2 text-body">
              <li className="rounded-md border border-rule p-space-3">
                2 visitor requests waiting
              </li>
              <li className="rounded-md border border-rule p-space-3">
                3 deliveries need a response
              </li>
            </ul>
          </Card>
          <Card title="Coming Up">
            <ul className="grid gap-space-2 text-body">
              <li className="rounded-md border border-rule p-space-3">
                Monthly meeting · 28 Nov
              </li>
              <li className="rounded-md border border-rule p-space-3">
                Bill due · 10 Dec
              </li>
            </ul>
          </Card>
        </div>
      </section>
    </Shell>
  );
}

export default function P57Fixture() {
  return (
    <LanguageProvider initialLocale="en" mode="device">
      <Suspense fallback={<p className="p-space-5">Loading preview…</p>}>
        <Preview />
      </Suspense>
    </LanguageProvider>
  );
}
