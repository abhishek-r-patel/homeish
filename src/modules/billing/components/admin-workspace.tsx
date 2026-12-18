// Admin billing workspace: bills, payment review, fines, reports and setup.
import { BulkImportControl } from '@/components/home/bulk-import';
import { FeatureTabs } from '@/components/home/feature-tabs';
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { getFeatureTabs } from '@/core/home/feature-tabs';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { readReportPeriod } from '@/modules/analytics/server/report-period';
import {
  BillsSection,
  FinesSection,
  PaymentsSection,
} from '@/modules/billing/components/admin-list-sections';
import { ReportsSection } from '@/modules/billing/components/admin-report-section';
import { CollectionEfficiencyPanel } from '@/modules/billing/components/collection-efficiency';
import { DuesFollowUpPanel } from '@/modules/billing/components/collection-reports';
import { BillingEstimatePanel } from '@/modules/billing/components/estimate';
import { PaymentPlansPanel } from '@/modules/billing/components/payment-plans';
import { RecoveryActionsPanel } from '@/modules/billing/components/recovery-actions';
import { BillingSetup } from '@/modules/billing/components/setup';
import { getBillingDuesFollowUp } from '@/modules/billing/server/collection-operations';
import { todayInTimeZone } from '@/modules/billing/server/format';
import {
  getBillingAdminContext,
  getBillingCollectionEfficiency,
  getBillingSetup,
  listBillingEstimateCharges,
  listBillingEstimateUnits,
  listBillingPaymentPlanBills,
  listBillingPaymentPlans,
  listBillingRecoveryActions,
  listBillingUnits,
} from '@/modules/billing/server/operations';
import Link from 'next/link';
import type { ReactNode } from 'react';

const TABS = [
  { id: 'bills', label: 'Bills' },
  { id: 'payments', label: 'Payments' },
  { id: 'fines', label: 'Fines' },
  { id: 'reports', label: 'Reports' },
  { id: 'estimate', label: 'Estimate' },
  { id: 'payment-plans', label: 'Payment Plans' },
  { id: 'recovery', label: 'Recovery Follow-ups' },
  { id: 'collection-efficiency', label: 'Collection Efficiency' },
  { id: 'dues-follow-up', label: 'Dues Follow-up', adminOnly: true },
  { id: 'charge-types', label: 'Charge Types' },
  { id: 'payment-settings', label: 'Payment Settings' },
] as const;

type TabId = (typeof TABS)[number]['id'];
type SearchParams = Record<string, string | string[] | undefined>;

function single(params: SearchParams, key: string) {
  const value = params[key];
  return typeof value === 'string' ? value : undefined;
}

function pageNumber(params: SearchParams) {
  const value = Number(single(params, 'page') ?? '1');
  return Number.isInteger(value) && value >= 1 && value <= 1000 ? value : 1;
}

function isoDate(value: string | undefined) {
  return value &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value))
    ? value
    : undefined;
}

export async function BillingAdminWorkspace({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const params = await searchParams;
  const requested = single(params, 'tab');
  const tab: TabId = TABS.find((item) => item.id === requested)?.id ?? 'bills';
  const admin = await getBillingAdminContext();
  const today = todayInTimeZone(admin.timezone);
  const page = pageNumber(params);
  const monthStart = `${today.slice(0, 8)}01`;
  let from = isoDate(single(params, 'from')) ?? monthStart;
  let to = isoDate(single(params, 'to')) ?? today;
  const rangeReset = from > to;
  if (rangeReset) {
    from = monthStart;
    to = today;
  }

  let content: ReactNode;
  if (tab === 'bills') {
    content = (
      <BillsSection canManage={admin.canManage} page={page} today={today} />
    );
  } else if (tab === 'payments') {
    content = (
      <PaymentsSection
        canManage={admin.canManage}
        page={page}
        staleDays={admin.settings.pending_confirmation_alert_days}
        today={today}
      />
    );
  } else if (tab === 'fines') {
    content = <FinesSection canManage={admin.canManage} today={today} />;
  } else if (tab === 'reports') {
    content = (
      <ReportsSection
        canExport={admin.canExportMonthlyCollection}
        from={from}
        period={readReportPeriod(single(params, 'period'))}
        timezone={admin.timezone}
        to={to}
      />
    );
  } else if (tab === 'dues-follow-up') {
    content = admin.canFollowUpDues ? (
      <DuesFollowUpPanel report={await getBillingDuesFollowUp()} />
    ) : (
      <Banner tone="warning" title={t('You Do Not Have Access to This Page')}>
        {t('Only administrators can see the dues follow-up list.')}
      </Banner>
    );
  } else if (tab === 'estimate') {
    const [charges, units] = await Promise.all([
      listBillingEstimateCharges(),
      listBillingEstimateUnits(),
    ]);
    content = <BillingEstimatePanel charges={charges} units={units} />;
  } else if (tab === 'payment-plans') {
    const [plans, bills] = await Promise.all([
      listBillingPaymentPlans(),
      admin.canManage ? listBillingPaymentPlanBills() : Promise.resolve([]),
    ]);
    content = (
      <PaymentPlansPanel
        bills={bills}
        canManage={admin.canManage}
        plans={plans}
        today={today}
      />
    );
  } else if (tab === 'recovery') {
    const [recovery, units] = await Promise.all([
      listBillingRecoveryActions(),
      admin.canManage ? listBillingUnits() : Promise.resolve([]),
    ]);
    content = (
      <RecoveryActionsPanel
        actions={recovery.actions}
        admins={recovery.admins}
        canManage={admin.canManage}
        today={today}
        units={units}
      />
    );
  } else if (tab === 'collection-efficiency') {
    const asOfDate = isoDate(single(params, 'asOfDate')) ?? today;
    const report = await getBillingCollectionEfficiency({ asOfDate });
    content = <CollectionEfficiencyPanel report={report} />;
  } else {
    const setup = await getBillingSetup();
    content = <BillingSetup {...setup} embedded />;
  }

  const featureTabs = await getFeatureTabs('accounts');
  return (
    <section className="grid gap-space-5">
      <FeatureTabs items={featureTabs} />
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Billing')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Maintenance bills, payments, fines and collection reports. Residents pay the society directly.',
          )}
        </p>
      </header>
      {!admin.canManage ? (
        <Banner tone="info">
          {admin.suspended
            ? t('This society is suspended. Billing information is read-only.')
            : t('Read-only access. Only administrators can change billing.')}
        </Banner>
      ) : null}
      {admin.canManage ? (
        <Card
          title={t('Import Opening Dues from CSV')}
          description={t(
            'Opening dues can be imported once. Preview every row before saving all bills together.',
          )}
        >
          <BulkImportControl kind="opening_dues" />
        </Card>
      ) : null}
      {tab === 'reports' && rangeReset ? (
        <Banner tone="warning">
          {t('The start date was after the end date, so this month is shown.')}
        </Banner>
      ) : null}
      <nav aria-label={t('Billing sections')} className="overflow-x-auto">
        <ul className="flex min-w-max gap-space-1 border-b border-rule">
          {TABS.filter(
            (item) =>
              !('adminOnly' in item) ||
              admin.canFollowUpDues ||
              item.id === tab,
          ).map((item) => {
            const active = item.id === tab;
            return (
              <li key={item.id}>
                <Link
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-12 items-center border-b-2 px-space-4 text-body-strong focus-visible:outline-2 focus-visible:outline-focus ${active ? 'border-brand text-brand' : 'border-transparent text-ink-muted hover:text-ink'}`}
                  href={`/admin/billing?tab=${item.id}`}
                >
                  {t(item.label)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {content}
    </section>
  );
}
