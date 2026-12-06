// Show the admin and committee dashboard (A-01): today's figures, the next meeting, items needing attention
// and recent activity, with each section loading or failing on its own.
'use client';

import { EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleIconTile } from '@/components/ui/module-icon';
import type {
  AdminActionsFeed,
  AdminHomeData,
} from '@/core/home/admin-operations';
import {
  ADMIN_ACTIVITY_LABELS,
  adminActionLabel,
} from '@/core/home/admin-presentation';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import type { ModuleKey } from '@/core/modules';
import Link from 'next/link';
import type { ReactNode } from 'react';
const RETRY_HREF = '/admin';

export type Snapshot = AdminHomeData['snapshot'];

export type Tile = {
  key: string;
  label: string;
  href: string;
  value: string | null;
  moduleKey: ModuleKey;
};

export type AttentionRow = {
  key: string;
  label: string;
  href: string;
  count: number | null;
  context?: string;
  moduleKey: ModuleKey;
};

export function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="grid gap-space-3">
      <h2 className="text-heading" id={id}>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function UnavailableRow({ label }: { label: string }) {
  const { translate: t } = useUiTranslator();
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-space-3 p-space-4">
      <span className="grid gap-space-1">
        <span className="text-body-strong">{label}</span>
        <span className="text-caption text-ink-muted">{t('Unavailable')}</span>
      </span>
      <Link className="text-body-strong underline" href={RETRY_HREF}>
        {t('Retry')}
      </Link>
    </div>
  );
}

export function ok<T extends { status: string }>(section: T | null) {
  return section?.status === 'ok'
    ? (section as Extract<T, { status: 'ok' }>)
    : null;
}

export function todayTiles(
  snapshot: Snapshot,
  money: (paise: string) => string,
  count: (value: number) => string,
) {
  const tiles: Tile[] = [];
  const { visitors, requests, billing } = snapshot;
  if (visitors) {
    const value = ok(visitors);
    tiles.push({
      key: 'visitors-today',
      label: 'Visitors Today',
      href: '/admin/visitors',
      value: value ? count(value.today) : null,
      moduleKey: 'visitor',
    });
  }
  if (requests) {
    const value = ok(requests);
    tiles.push({
      key: 'requests-open',
      label: 'Open Requests',
      href: '/admin/requests',
      value: value ? count(value.open) : null,
      moduleKey: 'service_request',
    });
  }
  if (billing) {
    const value = ok(billing);
    tiles.push(
      {
        key: 'billing-collected',
        label: 'Collected This Month',
        href: '/admin/billing?tab=reports',
        value: value ? money(value.collected_month_paise) : null,
        moduleKey: 'billing',
      },
      {
        key: 'billing-outstanding',
        label: 'Outstanding',
        href: '/admin/billing?tab=reports',
        value: value ? money(value.outstanding_paise) : null,
        moduleKey: 'billing',
      },
    );
  }
  return tiles;
}

export function attentionRows(snapshot: Snapshot): AttentionRow[] {
  const rows: AttentionRow[] = [];
  const { billing, amc, stock, tenancy, registrations, requests } = snapshot;
  if (requests) {
    rows.push({
      key: 'requests-overdue',
      label: 'Overdue Requests',
      href: '/admin/requests?status=overdue',
      count: ok(requests)?.overdue ?? null,
      moduleKey: 'service_request',
    });
  }
  if (billing) {
    const value = ok(billing);
    rows.push(
      {
        key: 'overdue-units',
        label: 'Units with Overdue Bills',
        href: '/admin/billing?tab=reports',
        count: value?.overdue_units ?? null,
        moduleKey: 'billing',
      },
      {
        key: 'pending-payments',
        label: 'Payments to Confirm',
        href: '/admin/billing?tab=payments',
        count: value?.pending_payments ?? null,
        moduleKey: 'billing',
      },
    );
  }
  if (amc) {
    rows.push({
      key: 'amc-urgent',
      label: 'AMC Contracts Ending Soon',
      href: '/admin/amc?status=urgent',
      count: ok(amc)?.urgent ?? null,
      moduleKey: 'amc',
    });
  }
  if (stock) {
    const value = ok(stock);
    rows.push({
      key: 'stock-low',
      label: 'Items Low on Stock',
      href: '/admin/housekeeping',
      count: value?.low ?? null,
      context: value ? 'out' : undefined,
      moduleKey: 'housekeeping',
    });
  }
  if (tenancy) {
    rows.push({
      key: 'tenancy-pending',
      label: 'Tenancy Requests to Review',
      href: '/admin/tenancy',
      count: ok(tenancy)?.pending ?? null,
      moduleKey: 'tenancy',
    });
  }
  if (registrations) {
    rows.push({
      key: 'registrations-pending',
      label: 'Registrations to Approve',
      href: '/admin/members',
      count: ok(registrations)?.pending ?? null,
      moduleKey: 'core',
    });
  }
  return rows;
}

export function AdminActions({
  feed,
  timezone,
}: {
  feed: Exclude<AdminActionsFeed, null>;
  timezone: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  const displayLocale = locale ?? 'en';
  return (
    <Section id="admin-home-actions" title={t('Admin Actions')}>
      <p className="text-caption text-ink-muted">
        {t('Changes made by admins and committee members in the last 7 days.')}
      </p>
      {feed.status === 'unavailable' ? (
        <div className="rounded-md border border-rule bg-surface">
          <UnavailableRow label={t('Admin Actions')} />
        </div>
      ) : feed.items.length ? (
        <ul className="grid gap-space-3">
          {feed.items.map((item) => (
            <li
              className="flex min-h-14 flex-wrap items-center gap-space-3 p-space-4"
              key={item.id}
            >
              <ModuleIconTile
                moduleKey={adminActionModule(item.action)}
                size="sm"
              />
              <span className="grid gap-space-1">
                <span className="text-body-strong">
                  {t(adminActionLabel(item.action))}
                </span>
                <span className="text-caption text-ink-muted">
                  {item.actor_role === 'admin' ? t('Admin') : t('Committee')}
                </span>
              </span>
              <time
                className="text-caption text-ink-muted"
                dateTime={item.created_at}
              >
                {formatLocalizedDateTime(
                  new Date(item.created_at),
                  displayLocale,
                  {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: timezone,
                  },
                )}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          description={t(
            'Changes to payments, members, notices and settings will appear here.',
          )}
          title={t('No Admin Actions This Week')}
        />
      )}
    </Section>
  );
}

export function adminActionModule(action: string): ModuleKey {
  const prefix = action.split('.')[0];
  if (
    prefix === 'billing' ||
    prefix === 'notice' ||
    prefix === 'amc' ||
    prefix === 'delivery' ||
    prefix === 'expense' ||
    prefix === 'sos' ||
    prefix === 'staff' ||
    prefix === 'tenancy' ||
    prefix === 'visitor'
  ) {
    return prefix;
  }
  return 'core';
}

export function activityModule(
  kind: keyof typeof ADMIN_ACTIVITY_LABELS,
): ModuleKey {
  if (kind === 'request_opened' || kind === 'request_resolved') {
    return 'service_request';
  }
  if (kind === 'notice_published') return 'notice';
  if (kind === 'meeting_scheduled' || kind === 'meeting_held') return 'meeting';
  return 'core';
}
