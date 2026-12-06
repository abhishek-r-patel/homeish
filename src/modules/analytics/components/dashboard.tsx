// Render the committee analytics dashboard: range links, admin actions and one accessible card per metric.
'use client';
import { EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ANALYTICS_MONTH_OPTIONS,
  type AnalyticsDashboard,
  type AnalyticsMoneyRange,
} from '@/modules/analytics/schemas/validation';
import {
  formatFinancialYear,
  formatGeneratedAt,
} from '@/modules/analytics/server/format';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { MetricCard } from './metric-cards';

const linkClass =
  'text-brand underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
const pillClass =
  'inline-flex min-h-12 items-center rounded-md border px-space-3 text-caption focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
const actionClass =
  'inline-flex min-h-12 items-center rounded-md border border-rule-strong bg-surface px-space-4 text-body-strong text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

export type AnalyticsDashboardViewProps = {
  dashboard: AnalyticsDashboard;
  canManage: boolean;
  canExport: boolean;
  basePath: string;
  settingsHref: string;
  exportPath?: string;
  headlines?: ReactNode;
};

function rangeHref(
  basePath: string,
  months: number,
  money: AnalyticsMoneyRange,
): string {
  const params = new URLSearchParams({ months: String(months), money });
  return `${basePath}?${params.toString()}`;
}

function exportHref(
  exportPath: string,
  format: 'csv' | 'pdf',
  months: number,
  money: AnalyticsMoneyRange,
): string {
  const params = new URLSearchParams({
    format,
    months: String(months),
    money,
  });
  return `${exportPath}?${params.toString()}`;
}

function RangeLink({
  current,
  href,
  children,
}: {
  current: boolean;
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      aria-current={current ? 'true' : undefined}
      className={`${pillClass} ${
        current
          ? 'border-brand bg-brand-tint font-semibold text-brand'
          : 'border-rule bg-surface text-ink'
      }`}
      href={href}
      scroll={false}
    >
      {children}
    </Link>
  );
}

function RangeControls({
  dashboard,
  basePath,
}: {
  dashboard: AnalyticsDashboard;
  basePath: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <div className="grid gap-space-3">
      <nav aria-label={t('Trend range')}>
        <p
          className="mb-space-1 text-caption text-ink-muted"
          id="analytics-range-label"
        >
          {t('Show trends for')}
        </p>
        <ul
          aria-labelledby="analytics-range-label"
          className="flex flex-wrap gap-space-2"
        >
          {ANALYTICS_MONTH_OPTIONS.map((months) => (
            <li key={months}>
              <RangeLink
                current={dashboard.months === months}
                href={rangeHref(basePath, months, dashboard.moneyRange)}
              >
                {t('Last {count} months', { count: months })}
              </RangeLink>
            </li>
          ))}
        </ul>
      </nav>
      <nav aria-label={t('Money range')}>
        <p
          className="mb-space-1 text-caption text-ink-muted"
          id="analytics-money-label"
        >
          {t('Money')}
        </p>
        <ul
          aria-labelledby="analytics-money-label"
          className="flex flex-wrap gap-space-2"
        >
          <li>
            <RangeLink
              current={dashboard.moneyRange === 'months'}
              href={rangeHref(basePath, dashboard.months, 'months')}
            >
              {t('Last {count} months', { count: dashboard.months })}
            </RangeLink>
          </li>
          <li>
            <RangeLink
              current={dashboard.moneyRange === 'fy'}
              href={rangeHref(basePath, dashboard.months, 'fy')}
            >
              {t('This financial year ({year})', {
                year: formatFinancialYear(dashboard.today, locale ?? 'en'),
              })}
            </RangeLink>
          </li>
        </ul>
      </nav>
    </div>
  );
}

export function AnalyticsDashboardView({
  dashboard,
  canManage,
  canExport,
  basePath,
  settingsHref,
  exportPath = '/api/analytics/export',
  headlines,
}: AnalyticsDashboardViewProps) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <div className="grid min-w-0 gap-space-5">
      <header className="grid gap-space-3">
        <div className="flex flex-wrap items-start justify-between gap-space-3">
          <div className="grid gap-space-1">
            <h1 className="text-title font-semibold">{t('Analytics')}</h1>
            <p className="text-caption text-ink-muted">
              {t('Society totals only, worked out live. Updated {date}.', {
                date: formatGeneratedAt(
                  dashboard.generatedAt,
                  dashboard.timezone,
                  locale ?? 'en',
                ),
              })}
            </p>
          </div>
          {canManage || canExport ? (
            <div className="flex flex-wrap gap-space-2">
              {canManage ? (
                <Link className={actionClass} href={settingsHref}>
                  {t('Settings')}
                </Link>
              ) : null}
              {canExport ? (
                <>
                  <a
                    className={actionClass}
                    href={exportHref(
                      exportPath,
                      'csv',
                      dashboard.months,
                      dashboard.moneyRange,
                    )}
                  >
                    {t('Export CSV')}
                  </a>
                  <a
                    className={actionClass}
                    href={exportHref(
                      exportPath,
                      'pdf',
                      dashboard.months,
                      dashboard.moneyRange,
                    )}
                  >
                    {t('Export PDF')}
                  </a>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
        <RangeControls basePath={basePath} dashboard={dashboard} />
        {canExport ? (
          <p className="text-caption text-ink-muted">
            {t('PDF and CSV exports remain in English.')}
          </p>
        ) : null}
      </header>
      {headlines}
      {dashboard.metrics.length === 0 ? (
        <EmptyState
          title={t('No Analytics Selected')}
          description={
            canManage
              ? t(
                  'Choose the figures you want to see, or turn on the modules they come from.',
                )
              : t(
                  'An administrator has not chosen any figures yet, or their modules are turned off.',
                )
          }
          action={
            canManage ? (
              <Link className={linkClass} href={settingsHref}>
                {t('Choose Analytics')}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-space-4 expanded:grid-cols-2">
          {dashboard.metrics.map((metric) => (
            <MetricCard key={metric.key} metric={metric} />
          ))}
        </div>
      )}
    </div>
  );
}
