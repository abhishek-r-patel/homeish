// Exercise the admin home (A-01) with synthetic data without accessing hosted services.
'use client';

import { AdminGroupCards } from '@/components/home/admin-group-cards';
import { AdminHome } from '@/components/home/admin-home';
import { LanguageProvider } from '@/components/language-provider';
import { AdminShell, CommitteeShell } from '@/components/shell-views';
import { Banner, Skeleton } from '@/components/ui/feedback';
import type { AdminActionsFeed } from '@/core/home/admin-operations';
import type { AdminHomeSnapshot } from '@/core/home/admin-validation';
import type { ModuleKey } from '@/core/modules';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

const enabledModules: ModuleKey[] = [
  'core',
  'visitor',
  'billing',
  'service_request',
  'housekeeping',
  'amc',
  'notice',
  'tenancy',
  'meeting',
];
const sample: AdminHomeSnapshot = {
  timezone: 'Asia/Kolkata',
  server_now: '2026-11-20T08:00:00Z',
  visitors: { status: 'ok', today: 12, inside: 3 },
  requests: { status: 'ok', open: 7, overdue: 2 },
  billing: {
    status: 'ok',
    collected_month_paise: '45000000',
    outstanding_paise: '1250000',
    overdue_units: 4,
    pending_payments: 2,
  },
  amc: { status: 'ok', urgent: 1 },
  stock: { status: 'ok', low: 3, out: 1 },
  tenancy: { status: 'ok', pending: 1 },
  registrations: { status: 'ok', pending: 2 },
  meeting: {
    status: 'ok',
    next: {
      id: 'b1d55fc3-0751-4b79-86c1-5b3e25942392',
      title: 'Annual general meeting',
      starts_at: '2026-11-28T12:30:00Z',
      venue: 'Clubhouse',
    },
  },
  activity: {
    status: 'ok',
    items: [
      {
        id: 'b2d55fc3-0751-4b79-86c1-5b3e25942392',
        kind: 'request_opened',
        title: 'Plumbing',
        unit_number: 'A-101',
        occurred_at: '2026-11-20T07:30:00Z',
      },
      {
        id: 'b3d55fc3-0751-4b79-86c1-5b3e25942392',
        kind: 'notice_published',
        title: 'Water shutdown on Sunday',
        unit_number: null,
        occurred_at: '2026-11-19T10:00:00Z',
      },
      {
        id: 'b4d55fc3-0751-4b79-86c1-5b3e25942392',
        kind: 'registration',
        title: null,
        unit_number: null,
        occurred_at: '2026-11-18T09:00:00Z',
      },
    ],
  },
};
const sampleActions: AdminActionsFeed = {
  status: 'ok',
  items: [
    {
      id: '2',
      action: 'billing.payment.confirm',
      actor_role: 'admin',
      created_at: '2026-11-20T06:00:00Z',
    },
    {
      id: '1',
      action: 'notice.publish',
      actor_role: 'committee',
      created_at: '2026-11-19T10:00:00Z',
    },
  ],
};
const unavailable = { status: 'unavailable' } as const;

function Fixture() {
  const params = useSearchParams();
  const state = params.get('state');
  const committee = state === 'committee';
  let snapshot: AdminHomeSnapshot = sample;
  let actions: AdminActionsFeed = committee ? null : sampleActions;
  if (state === 'unavailable') {
    snapshot = {
      ...sample,
      requests: unavailable,
      billing: unavailable,
      meeting: unavailable,
      activity: unavailable,
    };
    actions = unavailable;
  } else if (state === 'empty') {
    snapshot = {
      ...sample,
      visitors: null,
      amc: null,
      stock: null,
      tenancy: null,
      meeting: { status: 'ok', next: null },
      activity: { status: 'ok', items: [] },
    };
    actions = { status: 'ok', items: [] };
  }
  const Shell = committee ? CommitteeShell : AdminShell;

  return (
    <LanguageProvider
      initialLocale={params.get('locale') === 'hi' ? 'hi' : 'en'}
      mode="device"
    >
      <Shell
        enabledModules={enabledModules}
        quickActions={[
          {
            key: 'notice.create',
            href: '/admin/notices/new',
            label: 'Post a notice',
            moduleKey: 'notice',
          },
        ]}
        workspaceSearchAction={async (input) => ({
          ok: true,
          data: {
            query: String(input),
            pages: [
              {
                kind: 'page',
                href: '/fixtures/admin-home?jump=billing',
                label: 'Billing',
                moduleKey: 'billing',
                topic: 'Money',
              },
            ],
            actions: [
              {
                kind: 'action',
                key: 'notice.create',
                href: '/admin/notices/new',
                label: 'Post a notice',
                moduleKey: 'notice',
                permissions: { admin: 'notice:create' },
              },
            ],
            records: [
              {
                kind: 'person',
                record_id: 'f1d55fc3-0751-4b79-86c1-5b3e25942392',
                title: 'Synthetic Resident',
                subtitle: 'A-202',
                href: '/admin/members',
              },
              {
                kind: 'flat',
                record_id: 'd1d55fc3-0751-4b79-86c1-5b3e25942392',
                title: 'A-101',
                subtitle: 'Flat',
                href: '/admin/structure',
              },
            ],
          },
        })}
      >
        <div className="grid gap-space-5">
          <Banner tone="info">
            Synthetic dashboard preview; no real society data.
          </Banner>
          {state === 'loading' ? (
            <Skeleton label="Loading dashboard" rows={8} />
          ) : state === 'group' ? (
            <section className="grid gap-space-4">
              <header className="grid gap-space-2">
                <p className="text-caption text-brand">Workspace</p>
                <h1 className="text-heading font-semibold">Money</h1>
              </header>
              <AdminGroupCards
                items={[
                  {
                    count: 2,
                    href: '/admin/billing?tab=payments',
                    label: 'Billing',
                    moduleKey: 'billing',
                    moduleName: 'Billing',
                    status: '2 payments wait for confirmation',
                  },
                  {
                    count: 1,
                    href: '/admin/expenses',
                    label: 'Expenses',
                    moduleKey: 'expense',
                    moduleName: 'Expenses and accounts',
                    status: null,
                  },
                ]}
              />
            </section>
          ) : (
            <AdminHome
              actions={actions}
              gateContacts={
                state === 'gate'
                  ? [
                      {
                        label: 'Main gate',
                        phone: '100',
                        sort_order: 0,
                      },
                      {
                        label: 'Back gate',
                        phone: '101',
                        sort_order: 1,
                      },
                    ]
                  : []
              }
              comingUp={
                state === 'empty'
                  ? []
                  : [
                      {
                        source: 'meeting',
                        item_id: 'b1d55fc3-0751-4b79-86c1-5b3e25942392',
                        title: 'Annual general meeting',
                        occurs_at: '2026-11-28T12:30:00Z',
                        href: '/admin/meetings/b1d55fc3-0751-4b79-86c1-5b3e25942392',
                      },
                    ]
              }
              collectionGraph={
                state === 'empty'
                  ? null
                  : {
                      today: '2026-11-20',
                      rows: Array.from({ length: 6 }, (_, index) => ({
                        month: `2026-${String(index + 6).padStart(2, '0')}-01`,
                        bill_count: 1,
                        billed_paise: '500000',
                        waived_paise: '0',
                        net_billed_paise: '500000',
                        collected_paise: String(250000 + index * 50000),
                        collection_percent: 50 + index * 10,
                      })),
                      period: '6m',
                      range: {
                        from: '2026-06-01',
                        toMonth: '2026-11-01',
                        to: '2026-11-30',
                      },
                    }
              }
              managingBodyName="Association"
              gettingStarted={{
                dismissed: false,
                residents_joined_percent: 75,
                total_units: 20,
                joined_units: 10,
                steps: [
                  {
                    key: 'society_details',
                    module_key: 'core',
                    title: 'Add society details',
                    href: '/admin/society-profile',
                    complete: true,
                  },
                  {
                    key: 'units',
                    module_key: 'core',
                    title: 'Add towers and flats',
                    href: '/admin/structure',
                    complete: false,
                  },
                ],
              }}
              allQuickActions={[
                {
                  key: 'notice.create',
                  href: '/admin/notices/new',
                  label: 'Post a notice',
                  moduleKey: 'notice',
                  permissions: { admin: 'notice:create' },
                },
                {
                  key: 'billing.generate',
                  href: '/admin/billing/generate',
                  label: 'Generate monthly bills',
                  moduleKey: 'billing',
                  permissions: { admin: 'billing:charges:manage' },
                },
              ]}
              quickActions={[
                {
                  key: 'notice.create',
                  href: '/admin/notices/new',
                  label: 'Post a notice',
                  moduleKey: 'notice',
                  permissions: { admin: 'notice:create' },
                },
              ]}
              resetPinsAction={async () => ({
                ok: true,
                message: 'Dashboard actions reset.',
              })}
              savePinsAction={async () => ({
                ok: true,
                message: 'Dashboard actions saved.',
              })}
              snapshot={snapshot}
              suspended={state === 'suspended'}
            />
          )}
        </div>
      </Shell>
    </LanguageProvider>
  );
}

export default function AdminHomeFixture() {
  return (
    <Suspense fallback={null}>
      <Fixture />
    </Suspense>
  );
}
