// Explain only the current household's frozen maintenance calculation.
'use client';

import { Card } from '@/components/ui/record-display';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { BillingBillDetails } from '@/modules/billing/schemas/validation';

export function MaintenanceBreakdown({
  breakdown,
}: {
  breakdown: BillingBillDetails['maintenance_breakdown'];
}) {
  const { locale, translate: t } = useUiTranslator();
  if (!breakdown.length) return null;
  return (
    <Card
      title={t('Adopted Maintenance Explanation')}
      description={t(
        'This is the frozen calculation for this bill only. Other flats are never shown.',
      )}
    >
      <ul className="grid gap-space-3">
        {breakdown.map((row) => (
          <li
            className="grid gap-space-2 rounded-md border border-rule p-space-3"
            key={row.bill_line_id}
          >
            <div className="flex flex-wrap justify-between gap-space-2">
              <strong>{row.charge_name}</strong>
              <span className="tabular-nums">
                {formatLocalizedCurrency(row.amount_paise, locale ?? 'en')}
              </span>
            </div>
            <dl className="grid gap-space-1 text-caption text-ink-muted">
              <div>
                <dt className="inline font-semibold">{t('Basis')}: </dt>
                <dd className="inline">
                  {t(
                    {
                      equal: 'Equal allocation',
                      area: 'Area allocation',
                      mixed: 'Fixed plus area',
                      custom: 'Approved custom amount',
                      percent_of_charge: 'Percentage of another charge',
                    }[row.basis],
                  )}
                </dd>
              </div>
              {row.area_sqft ? (
                <div>
                  <dt className="inline font-semibold">
                    {t('Recorded Area')}:{' '}
                  </dt>
                  <dd className="inline">
                    {row.area_sqft} {t('sq ft')}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt className="inline font-semibold">{t('Rounding')}: </dt>
                <dd className="inline">
                  {t('Largest remainder')} ·{' '}
                  {formatLocalizedCurrency(
                    row.balancing_adjustment_paise,
                    locale ?? 'en',
                  )}
                </dd>
              </div>
              <div>
                <dt className="inline font-semibold">{t('Approval')}: </dt>
                <dd className="inline">
                  {row.approval_reference} · {row.approval_on}
                </dd>
              </div>
            </dl>
            {row.provisional ? (
              <Banner tone="info">
                {t(
                  'Occupancy was provisional during comparison and was rechecked before this bill.',
                )}
              </Banner>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
