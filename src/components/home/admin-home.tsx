// Show the admin and committee dashboard (A-01): today's figures, the next meeting, items needing attention
'use client';

import Link from 'next/link';

import { RiArrowRightLine } from '@remixicon/react';

import { StatTile } from '@/components/ui/record-display';

import { ModuleIconTile } from '@/components/ui/module-icon';

import { Banner, EmptyState } from '@/components/ui/feedback';

import { useUiTranslator } from '@/components/ui/language';

import type { AdminHomeData } from '@/core/home/admin-operations';

import {
  ADMIN_ACTIVITY_LABELS,
  adminActivityLink,
} from '@/core/home/admin-presentation';

import {
  formatLocalizedCurrency,
  formatLocalizedDateTime,
  formatLocalizedNumber,
  formatLocalizedTime,
} from '@/core/i18n/format';

import {
  AdminActions,
  Section,
  UnavailableRow,
  activityModule,
  attentionRows,
  todayTiles,
} from './admin-home-sections';
import { CollectionGraph, ComingUp } from './dashboard-graphs';
import { GettingStartedCard, QuickActionTiles } from './dashboard-sections';

import type { ServerActionResult } from '@/core/actions/server-action';

import type { GateContact } from '@/modules/guards/server/gate-contacts';

import { CallGate } from '@/modules/guards/components/call-gate';

const RETRY_HREF = '/admin';

const rowClass =
  'flex min-h-14 flex-wrap items-center justify-between gap-space-3 p-space-4 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus';

const listClass =
  'overflow-hidden rounded-md border border-rule bg-surface [&>li]:border-b [&>li]:border-rule [&>li:last-child]:border-b-0';

const alertRowClass = `${rowClass} rounded-lg border border-rule bg-surface shadow-card`;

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
  dutiesEnabled = false,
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
    dutiesEnabled?: boolean;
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
      {dutiesEnabled ? (
        <Link
          className="flex min-h-14 items-center justify-between rounded-lg border border-rule bg-surface px-space-4 text-body-strong shadow-card"
          href="/admin/duties"
        >
          <span>{t('Duties')}</span>
          <span aria-hidden="true">→</span>
        </Link>
      ) : null}

      {suspended ? (
        <Banner tone="info">
          {t('This society is suspended. The dashboard is read-only.')}
        </Banner>
      ) : null}

      {tiles.length ? (
        <Section id="admin-home-today" title={t('Today')}>
          <ul className="grid grid-cols-1 gap-space-3 medium:grid-cols-2 expanded:grid-cols-3 xl:grid-cols-4">
            {tiles.map((tile) => (
              <li key={tile.key}>
                {tile.key === 'billing-collected' ? (
                  <Link
                    className="holo-surface block min-h-28 rounded-lg p-space-4 shadow-card outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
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
        <Section id="admin-home-attention" title={t('Needs Attention')}>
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
        <Section id="admin-home-activity" title={t('Society Activity')}>
          {activity.status === 'unavailable' ? (
            <div className="rounded-md border border-rule bg-surface">
              <UnavailableRow label={t('Society Activity')} />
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
                    <span className="grid min-w-0 flex-1 gap-space-1">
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
              title={t('No Recent Activity')}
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
