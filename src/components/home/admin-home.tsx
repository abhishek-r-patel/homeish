// Show the admin and committee dashboard (A-01): today's figures, the next meeting, items needing attention
// and recent activity, with each section loading or failing on its own.
'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { RiArrowRightLine } from '@remixicon/react';
import { StatTile } from '@/components/ui/data-display';
import { ModuleIconTile } from '@/components/ui/module-icon';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import type {
  AdminActionsFeed,
  AdminHomeData,
} from '@/core/home/admin-operations';
import {
  ADMIN_ACTIVITY_LABELS,
  adminActionLabel,
  adminActivityLink,
} from '@/core/home/admin-presentation';
import {
  formatLocalizedCurrency,
  formatLocalizedDateTime,
  formatLocalizedNumber,
  formatLocalizedTime,
} from '@/core/i18n/format';
import {
  CollectionGraph,
  ComingUp,
  GettingStartedCard,
  QuickActionTiles,
} from './dashboard-sections';
import type { ServerActionResult } from '@/core/actions/server-action';
import type { ModuleKey } from '@/core/modules';
import type { GateContact } from '@/modules/guards/server/gate-contacts';
import { CallGate } from '@/modules/guards/components/call-gate';

const RETRY_HREF = '/admin';
const rowClass =
  'flex min-h-14 flex-wrap items-center justify-between gap-space-3 p-space-4 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus';
const listClass =
  'overflow-hidden rounded-md border border-rule bg-surface [&>li]:border-b [&>li]:border-rule [&>li:last-child]:border-b-0';
const alertRowClass = `${rowClass} rounded-lg border border-rule bg-surface shadow-card`;

type Snapshot = AdminHomeData['snapshot'];
type Tile = {
  key: string;
  label: string;
  href: string;
  value: string | null;
  moduleKey: ModuleKey;
};
type AttentionRow = {
  key: string;
  label: string;
  href: string;
  count: number | null;
  context?: string;
  moduleKey: ModuleKey;
};

function Section({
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

function UnavailableRow({ label }: { label: string }) {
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

function ok<T extends { status: string }>(section: T | null) {
  return section?.status === 'ok'
    ? (section as Extract<T, { status: 'ok' }>)
    : null;
}

function todayTiles(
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
      label: 'Visitors today',
      href: '/admin/visitors',
      value: value ? count(value.today) : null,
      moduleKey: 'visitor',
    });
  }
  if (requests) {
    const value = ok(requests);
    tiles.push({
      key: 'requests-open',
      label: 'Open requests',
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
        label: 'Collected this month',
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

function attentionRows(snapshot: Snapshot): AttentionRow[] {
  const rows: AttentionRow[] = [];
  const { billing, amc, stock, tenancy, registrations, requests } = snapshot;
  if (requests) {
    rows.push({
      key: 'requests-overdue',
      label: 'Overdue requests',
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
        label: 'Units with overdue bills',
        href: '/admin/billing?tab=reports',
        count: value?.overdue_units ?? null,
        moduleKey: 'billing',
      },
      {
        key: 'pending-payments',
        label: 'Payments to confirm',
        href: '/admin/billing?tab=payments',
        count: value?.pending_payments ?? null,
        moduleKey: 'billing',
      },
    );
  }
  if (amc) {
    rows.push({
      key: 'amc-urgent',
      label: 'AMC contracts ending soon',
      href: '/admin/amc?status=urgent',
      count: ok(amc)?.urgent ?? null,
      moduleKey: 'amc',
    });
  }
  if (stock) {
    const value = ok(stock);
    rows.push({
      key: 'stock-low',
      label: 'Items low on stock',
      href: '/admin/housekeeping',
      count: value?.low ?? null,
      context: value ? 'out' : undefined,
      moduleKey: 'housekeeping',
    });
  }
  if (tenancy) {
    rows.push({
      key: 'tenancy-pending',
      label: 'Tenancy requests to review',
      href: '/admin/tenancy',
      count: ok(tenancy)?.pending ?? null,
      moduleKey: 'tenancy',
    });
  }
  if (registrations) {
    rows.push({
      key: 'registrations-pending',
      label: 'Registrations to approve',
      href: '/admin/members',
      count: ok(registrations)?.pending ?? null,
      moduleKey: 'core',
    });
  }
  return rows;
}

function AdminActions({
  feed,
  timezone,
}: {
  feed: Exclude<AdminActionsFeed, null>;
  timezone: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  const displayLocale = locale ?? 'en';
  return (
    <Section id="admin-home-actions" title={t('Admin actions')}>
      <p className="text-caption text-ink-muted">
        {t('Changes made by admins and committee members in the last 7 days.')}
      </p>
      {feed.status === 'unavailable' ? (
        <div className="rounded-md border border-rule bg-surface">
          <UnavailableRow label={t('Admin actions')} />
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
          title={t('No admin actions this week')}
        />
      )}
    </Section>
  );
}

function adminActionModule(action: string): ModuleKey {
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

function activityModule(kind: keyof typeof ADMIN_ACTIVITY_LABELS): ModuleKey {
  if (kind === 'request_opened' || kind === 'request_resolved') {
    return 'service_request';
  }
  if (kind === 'notice_published') return 'notice';
  if (kind === 'meeting_scheduled' || kind === 'meeting_held') return 'meeting';
  return 'core';
}

export function AdminHome({
  snapshot,
  actions,
  suspended,
  quickActions = [],
  allQuickActions = quickActions,
  comingUp = [],
  collectionGraph = null,
  managingBodyName = 'Association',
  gettingStarted = null,
  savePinsAction,
  resetPinsAction,
  gateContacts = [],
}: Omit<
  AdminHomeData,
  | 'quickActions'
  | 'allQuickActions'
  | 'comingUp'
  | 'collectionGraph'
  | 'managingBodyName'
  | 'gettingStarted'
> &
  Partial<
    Pick<
      AdminHomeData,
      | 'quickActions'
      | 'allQuickActions'
      | 'comingUp'
      | 'collectionGraph'
      | 'managingBodyName'
      | 'gettingStarted'
    >
  > & {
    gateContacts?: readonly GateContact[];
    savePinsAction?: (keys: string[]) => Promise<ServerActionResult>;
    resetPinsAction?: () => Promise<ServerActionResult>;
  }) {
  const { locale, translate: t } = useUiTranslator();
  const displayLocale = locale ?? 'en';
  const money = (paise: string) =>
    formatLocalizedCurrency(BigInt(paise), displayLocale);
  const count = (value: number) => formatLocalizedNumber(value, displayLocale);
  const dateTime = (value: string) =>
    formatLocalizedDateTime(new Date(value), displayLocale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: snapshot.timezone,
    });
  const tiles = todayTiles(snapshot, money, count);
  const attention = attentionRows(snapshot);
  const { activity, stock } = snapshot;
  const outOfStock = stock?.status === 'ok' ? stock.out : 0;

  return (
    <div className="grid min-w-0 gap-space-6">
      <header className="grid gap-space-2">
        <div className="flex flex-wrap items-start justify-between gap-space-4 rounded-lg border border-rule bg-surface p-space-5 shadow-card">
          <div className="grid gap-space-1">
            <p className="text-micro font-semibold uppercase tracking-wide text-brand">
              {t('{name} · Managing today', { name: managingBodyName })}
            </p>
            <h1 className="text-display font-semibold">{t('Dashboard')}</h1>
          </div>
          <CallGate contacts={gateContacts} />
        </div>
        <p className="text-caption text-ink-muted">
          {t('Updated {time}', {
            time: formatLocalizedTime(
              new Date(snapshot.server_now),
              displayLocale,
              { timeZone: snapshot.timezone },
            ),
          })}
        </p>
      </header>

      {suspended ? (
        <Banner tone="info">
          {t('This society is suspended. The dashboard is read-only.')}
        </Banner>
      ) : null}

      {tiles.length ? (
        <Section id="admin-home-today" title={t('Today')}>
          <ul className="grid grid-cols-2 gap-space-3 expanded:grid-cols-4">
            {tiles.map((tile) => (
              <li key={tile.key}>
                {tile.key === 'billing-collected' ? (
                  <Link
                    className="holo-surface block min-h-28 rounded-lg p-space-4 shadow-card outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus medium:p-space-5"
                    href={tile.value === null ? RETRY_HREF : tile.href}
                  >
                    <span className="relative z-10 grid gap-space-3">
                      <span className="flex items-center justify-between gap-space-2">
                        <span className="text-caption">{t(tile.label)}</span>
                        <ModuleIconTile moduleKey="billing" size="sm" />
                      </span>
                      <span className="break-all text-display font-semibold tabular-nums">
                        {tile.value ?? t('Unavailable')}
                      </span>
                      {tile.value === null ? (
                        <span className="text-caption">
                          {t('Select to retry')}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                ) : (
                  <StatTile
                    context={
                      tile.value === null ? t('Select to retry') : undefined
                    }
                    href={tile.value === null ? RETRY_HREF : tile.href}
                    icon={
                      <ModuleIconTile moduleKey={tile.moduleKey} size="sm" />
                    }
                    label={t(tile.label)}
                    value={tile.value ?? t('Unavailable')}
                  />
                )}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <GettingStartedCard setup={gettingStarted} />

      <QuickActionTiles
        actions={quickActions}
        availableActions={allQuickActions}
        savePinsAction={savePinsAction}
        resetPinsAction={resetPinsAction}
      />

      {attention.length ? (
        <Section id="admin-home-attention" title={t('Needs attention')}>
          <ul className={listClass}>
            {attention.map((row) => (
              <li key={row.key}>
                {row.count === null ? (
                  <div className="overflow-hidden rounded-lg border border-rule bg-surface shadow-card">
                    <UnavailableRow label={t(row.label)} />
                  </div>
                ) : (
                  <Link className={alertRowClass} href={row.href}>
                    <ModuleIconTile moduleKey={row.moduleKey} size="sm" />
                    <span className="grid min-w-0 flex-1 gap-space-1">
                      <span className="text-body-strong">{t(row.label)}</span>
                      {row.context === 'out' && outOfStock > 0 ? (
                        <span className="text-caption text-ink-muted">
                          {t('{count} out of stock', {
                            count: count(outOfStock),
                          })}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center gap-space-2 text-heading tabular-nums">
                      {count(row.count)}
                      <RiArrowRightLine aria-hidden="true" className="size-5" />
                    </span>
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {collectionGraph ? (
        <CollectionGraph points={collectionGraph.rows} />
      ) : null}

      <ComingUp items={comingUp} timezone={snapshot.timezone} />

      {activity ? (
        <Section id="admin-home-activity" title={t('Society activity')}>
          {activity.status === 'unavailable' ? (
            <div className="rounded-md border border-rule bg-surface">
              <UnavailableRow label={t('Society activity')} />
            </div>
          ) : activity.items.length ? (
            <ul className={listClass}>
              {activity.items.map((item) => (
                <li key={`${item.kind}-${item.id}`}>
                  <Link className={rowClass} href={adminActivityLink(item)}>
                    <ModuleIconTile
                      moduleKey={activityModule(item.kind)}
                      size="sm"
                    />
                    <span className="grid min-w-0 gap-space-1">
                      <span className="text-caption text-ink-muted">
                        {t(ADMIN_ACTIVITY_LABELS[item.kind])}
                        {item.unit_number ? ` · ${item.unit_number}` : ''}
                      </span>
                      {item.title ? (
                        <span className="break-words text-body-strong">
                          {item.title}
                        </span>
                      ) : null}
                      <time
                        className="text-caption text-ink-muted"
                        dateTime={item.occurred_at}
                      >
                        {dateTime(item.occurred_at)}
                      </time>
                    </span>
                    <RiArrowRightLine aria-hidden="true" className="size-5" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              description={t(
                'Requests, notices, meetings and registrations from the last 30 days will appear here.',
              )}
              title={t('No recent activity')}
            />
          )}
        </Section>
      ) : null}

      {actions ? (
        <AdminActions feed={actions} timezone={snapshot.timezone} />
      ) : null}
    </div>
  );
}
