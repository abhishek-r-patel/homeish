// Render Billing collection reports and controlled CSV exports.

import { Card, StatTile } from '@/components/ui/record-display';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
  formatLocalizedNumber,
} from '@/core/i18n/format';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import {
  REPORT_PERIODS,
  type ReportPeriod,
} from '@/modules/analytics/server/report-period';
import { getBillingMonthlyCollection } from '@/modules/billing/server/collection-operations';
import {
  getBillingDashboard,
  getBillingReportSummary,
} from '@/modules/billing/server/operations';
import Link from 'next/link';
import { MonthlyCollectionPanel } from './collection-reports';
import { ReportExportButtons } from './payment-recording';
import { textLinkClass } from './styles';

const dateInputClass =
  'min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body font-normal';
export async function ReportsSection({
  canExport,
  from,
  period,
  timezone,
  to,
}: {
  canExport: boolean;
  from: string;
  period: ReportPeriod;
  timezone: string;
  to: string;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const formatDate = (value: string) =>
    formatLocalizedDate(
      new Date(`${value.slice(0, 10)}T00:00:00.000Z`),
      locale,
      { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' },
    );
  const [dashboard, summary, monthly] = await Promise.all([
    getBillingDashboard({ from, to }),
    getBillingReportSummary({ from, to }),
    getBillingMonthlyCollection(period, timezone),
  ]);
  const periodHrefs = Object.fromEntries(
    REPORT_PERIODS.map((item) => [
      item,
      `/admin/billing?${new URLSearchParams({ tab: 'reports', from, to, period: item })}`,
    ]),
  ) as Record<ReportPeriod, string>;
  const money = (paise: string) => formatLocalizedCurrency(paise, locale);
  return (
    <div className="grid gap-space-5">
      <Card
        description={t(
          'Bills are counted by due date and collections by payment date.',
        )}
        title={t('Report period')}
      >
        <form
          action="/admin/billing"
          className="flex flex-wrap items-end gap-space-3"
          method="get"
        >
          <input name="tab" type="hidden" value="reports" />
          <input name="period" type="hidden" value={period} />
          <label className="grid gap-space-1 text-body-strong">
            {t('From')}
            <input
              className={dateInputClass}
              defaultValue={from}
              name="from"
              required
              type="date"
            />
          </label>
          <label className="grid gap-space-1 text-body-strong">
            {t('To')}
            <input
              className={dateInputClass}
              defaultValue={to}
              name="to"
              required
              type="date"
            />
          </label>
          <button
            className="inline-flex min-h-12 items-center rounded-md border border-rule-strong bg-surface px-space-4 text-body-strong hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            type="submit"
          >
            {t('Update')}
          </button>
        </form>
      </Card>
      <div className="grid gap-space-3 medium:grid-cols-2 large:grid-cols-4">
        <StatTile
          context={t('{count} bills due in period', {
            count: formatLocalizedNumber(dashboard.bill_count, locale),
          })}
          label={t('Billed')}
          value={formatLocalizedCurrency(dashboard.billed_paise, locale)}
        />
        <StatTile
          context={
            dashboard.collection_percent === null
              ? t('No bills in period')
              : t('{percent}% of billed', {
                  percent: formatLocalizedNumber(
                    dashboard.collection_percent,
                    locale,
                  ),
                })
          }
          label={t('Collected')}
          value={formatLocalizedCurrency(dashboard.collected_paise, locale)}
        />
        <StatTile
          context={t('{amount} waived', {
            amount: formatLocalizedCurrency(dashboard.waived_paise, locale),
          })}
          label={t('Outstanding')}
          value={formatLocalizedCurrency(dashboard.outstanding_paise, locale)}
        />
        <StatTile
          context={t('Confirmed payments dated in period')}
          label={t('Received')}
          value={formatLocalizedCurrency(dashboard.received_paise, locale)}
        />
      </div>
      <Card
        description={t('Units with the highest overdue balance today.')}
        title={t('Top defaulters')}
      >
        {dashboard.top_defaulters.length ? (
          <ol className="grid gap-space-2">
            {dashboard.top_defaulters.map((row) => (
              <li
                className="flex flex-wrap justify-between gap-space-3 border-b border-rule py-space-2"
                key={row.unit_id}
              >
                <Link
                  className={textLinkClass}
                  href={`/admin/billing/units/${row.unit_id}`}
                >
                  {formatLocalizedNumber(row.rank, locale)}. {row.unit_number}
                </Link>
                <span className="text-body tabular-nums">
                  {t('{amount} · {count} bills since {date}', {
                    amount: formatLocalizedCurrency(row.overdue_paise, locale),
                    count: formatLocalizedNumber(
                      row.overdue_bill_count,
                      locale,
                    ),
                    date: formatDate(row.oldest_due_date),
                  })}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-body text-ink-muted">{t('No overdue units.')}</p>
        )}
      </Card>
      <Card
        title={t('Collections by payment mode')}
        description={t('Confirmed payments dated in period')}
      >
        <dl className="grid gap-space-2">
          {summary.collections_by_mode.map((row) => (
            <div
              className="flex flex-wrap justify-between gap-space-2 border-b border-rule py-space-2"
              key={row.mode}
            >
              <dt>
                {t(
                  {
                    upi: 'UPI',
                    cash: 'Cash',
                    cheque: 'Cheque',
                    bank_transfer: 'Bank transfer',
                  }[row.mode],
                )}
              </dt>
              <dd>
                {money(row.amount_paise)} ·{' '}
                {t('{count} payments', {
                  count: formatLocalizedNumber(row.payment_count, locale),
                })}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card
        title={t('Wing totals')}
        description={t('Bills for the selected months, with current balances.')}
      >
        {!summary.block_totals.length ? (
          <p>{t('No bills in period')}</p>
        ) : (
          <ul className="grid gap-space-2">
            {summary.block_totals.map((row) => (
              <li
                className="border-b border-rule py-space-2"
                key={row.block_id ?? 'unassigned'}
              >
                <h3 className="text-body-strong">
                  {row.block_name ?? t('No wing assigned')}
                </h3>
                <dl className="flex flex-wrap gap-space-3">
                  <div>
                    <dt>{t('Billed')}</dt>
                    <dd>{money(row.billed_paise)}</dd>
                  </div>
                  <div>
                    <dt>{t('Collected')}</dt>
                    <dd>{money(row.collected_paise)}</dd>
                  </div>
                  <div>
                    <dt>{t('Outstanding')}</dt>
                    <dd>{money(row.outstanding_paise)}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card
        title={t('Bill status summary')}
        description={t('Bills for the selected months, with current balances.')}
      >
        <ul className="grid gap-space-2">
          {summary.status_summary.map((row) => (
            <li className="border-b border-rule py-space-2" key={row.status}>
              <h3 className="text-body-strong">
                {t(
                  {
                    due: 'Due',
                    partially_paid: 'Partly paid',
                    overdue: 'Overdue',
                    paid: 'Paid',
                    waived: 'Waived',
                    cancelled: 'Cancelled',
                  }[row.status],
                )}
              </h3>
              <dl className="flex flex-wrap gap-space-3">
                <div>
                  <dt>{t('Bills')}</dt>
                  <dd>{formatLocalizedNumber(row.bill_count, locale)}</dd>
                </div>
                <div>
                  <dt>{t('Billed')}</dt>
                  <dd>{money(row.total_paise)}</dd>
                </div>
                <div>
                  <dt>{t('Outstanding')}</dt>
                  <dd>{money(row.outstanding_paise)}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      </Card>
      <StatTile
        label={t('Unapplied advance credit')}
        value={money(summary.unapplied_credit_paise)}
        context={t('As of {date}', { date: formatDate(summary.credit_as_of) })}
      />
      <MonthlyCollectionPanel
        canExport={canExport}
        periodHrefs={periodHrefs}
        report={monthly}
      />
      <Card
        description={t(
          'Exports are recorded in the audit log. CSV files open in spreadsheet apps.',
        )}
        title={t('Export')}
      >
        <ReportExportButtons from={from} to={to} />
      </Card>
    </div>
  );
}
