// Show read-only as-of Billing collection efficiency.
'use client';

import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import { Card, StatTile } from '@/components/ui/record-display';
import type { BillingCollectionEfficiency } from '@/modules/billing/schemas/recovery-validation';
import { billingDate, billingMoney } from './presentation';
export function CollectionEfficiencyPanel({
  report,
}: {
  report: BillingCollectionEfficiency;
}) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <div className="grid gap-space-5">
      <Card
        description={t(
          'Confirmed payments allocated to bills due by this date; advance credit is excluded.',
        )}
        title={t('As-of Date: {date}', {
          date: billingDate(report.as_of_date, locale),
        })}
      >
        <form
          action="/admin/billing"
          className="flex flex-wrap items-end gap-space-3"
          method="get"
        >
          <input name="tab" type="hidden" value="collection-efficiency" />
          <label className="grid gap-space-1 text-body-strong">
            {t('As-of Date')}
            <input
              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body font-normal"
              defaultValue={report.as_of_date}
              name="asOfDate"
              required
              type="date"
            />
          </label>
          <Button type="submit" variant="secondary">
            {t('Update')}
          </Button>
        </form>
      </Card>
      <div className="grid gap-space-3 medium:grid-cols-2">
        <StatTile
          context={t('Confirmed allocations to bills due by the as-of date')}
          label={t('Collected')}
          value={billingMoney(report.collected_paise, locale)}
        />
        <StatTile
          context={t('Original bill amounts less approved waivers')}
          label={t('Billed After Waivers')}
          value={billingMoney(report.billed_paise, locale)}
        />
        <StatTile
          context={
            report.collection_percent === null
              ? t('No bills were due by this date')
              : t('{percent}% collected', {
                  percent: new Intl.NumberFormat(
                    locale === 'hi' ? 'hi-IN' : 'en-IN',
                    { maximumFractionDigits: 1 },
                  ).format(report.collection_percent),
                })
          }
          label={t('Collection Efficiency')}
          value={
            report.collection_percent === null
              ? t('Not available')
              : `${new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
                  maximumFractionDigits: 1,
                }).format(report.collection_percent)}%`
          }
        />
      </div>
      <p className="text-caption text-ink-muted">
        {t(
          'This report is read-only and separate from the existing collection and defaulter reports.',
        )}
      </p>
    </div>
  );
}
