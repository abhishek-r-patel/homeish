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
  'parking',
  'patrol',
  'staff',
  'meeting',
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
            ? 'Committee Workspace'
            : 'Dashboard';
  const actions =
    role === 'resident'
      ? [
          { label: 'Pre-approve a Guest', moduleKey: 'visitor' as const },
          { label: 'View My Bill', moduleKey: 'billing' as const },
          { label: 'Raise a Request', moduleKey: 'service_request' as const },
          { label: 'My Household', moduleKey: 'core' as const },
        ]
      : role === 'guard'
        ? [
            { label: 'Log Visitor', moduleKey: 'visitor' as const },
            { label: 'Log Delivery', moduleKey: 'delivery' as const },
            { label: 'Gate Rounds', moduleKey: 'patrol' as const },
            { label: 'Vehicle Check', moduleKey: 'parking' as const },
          ]
        : role === 'housekeeping'
          ? [
              { label: 'Record Stock', moduleKey: 'housekeeping' as const },
              {
                label: 'Log Issue',
                moduleKey: 'service_request' as const,
              },
              {
                label: 'View Inventory',
                moduleKey: 'housekeeping' as const,
              },
              {
                label: 'Daily Checks',
                moduleKey: 'service_request' as const,
              },
            ]
          : role === 'committee'
            ? [
                { label: 'Reports', moduleKey: 'core' as const },
                { label: 'Meetings', moduleKey: 'meeting' as const },
                { label: 'Notices', moduleKey: 'notice' as const },
                { label: 'Requests', moduleKey: 'service_request' as const },
              ]
            : [
                { label: 'Post a Notice', moduleKey: 'notice' as const },
                { label: 'Review Payments', moduleKey: 'billing' as const },
                { label: 'Generate Bills', moduleKey: 'billing' as const },
                { label: 'Add Expense', moduleKey: 'expense' as const },
              ];

  const attention =
    role === 'housekeeping'
      ? ['Floor cleaner is low', 'Lobby repair needs a recheck']
      : role === 'committee'
        ? ['Review meeting minutes', 'Check open repair requests']
        : ['2 visitor requests waiting', '3 deliveries need a response'];
  const upcoming =
    role === 'guard'
      ? ['Tower A round · 11:00 AM', 'Shift handover · 2:00 PM']
      : role === 'housekeeping'
        ? ['Lobby inspection · 11:30 AM', 'Afternoon shift · 2:00 PM']
        : ['Monthly meeting · 28 Nov', 'Bill due · 10 Dec'];

  return (
    <Shell
      activeSocietyId="a57ab6d1-0000-4000-8000-000000000001"
      enabledModules={modules}
    >
      <section className="grid gap-space-5">
        <header className="grid gap-space-2">
          <p className="text-caption font-semibold uppercase text-brand">
            Green Meadows Residency
          </p>
          <h1 className="text-display font-bold">{title}</h1>
          <p className="text-body text-ink-muted">
            Today at a glance for Tower A and Tower B.
          </p>
        </header>
        {role === 'admin' || role === 'committee' ? (
          <div className="grid grid-cols-2 gap-space-3 expanded:grid-cols-4">
            <StatTile label="Visitors Today" value="12" />
            <StatTile label="Open Requests" value="7" />
            <StatTile label="Collected This Month" value="₹4,50,000.00" />
            <StatTile label="Outstanding" value="₹12,500.00" />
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
          {[
            { title: 'Needs Attention', items: attention },
            { title: 'Coming Up', items: upcoming },
          ].map((card) => (
            <Card key={card.title} title={card.title}>
              <ul className="grid gap-space-2 text-body">
                {card.items.map((item) => (
                  <li
                    className="rounded-md border border-rule p-space-3"
                    key={item}
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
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
