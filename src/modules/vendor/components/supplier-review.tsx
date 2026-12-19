// Show independent supplier ageing and evidence gaps from existing records.
'use client';
import { Card } from '@/components/ui/record-display';
import type { VendorSupplierReview } from '@/modules/vendor/schemas/supplier-review';
import { useVendorPresentation } from './presentation';

export function SupplierReviewView({ data }: { data: VendorSupplierReview }) {
  const { t, money, date } = useVendorPresentation();
  return (
    <Card
      title={t('Supplier Review')}
      description={t(
        'Evidence and payment states are separate. This view does not approve or move money.',
      )}
    >
      <p className="text-caption text-ink-muted">
        {t('As of {date}', { date: date(data.as_of) })}
      </p>
      {data.suppliers.length ? (
        <div className="grid gap-space-3">
          {data.suppliers.map((supplier) => (
            <div
              className="grid gap-space-2 rounded-md border border-rule p-space-3"
              key={supplier.vendor_id}
            >
              <strong>{supplier.vendor_name}</strong>
              <p className="text-caption">
                {t('{paid} paid · {outstanding} outstanding', {
                  paid: money(supplier.paid_paise),
                  outstanding: money(supplier.outstanding_paise),
                })}
              </p>
              <dl className="grid gap-space-2 medium:grid-cols-5">
                {[
                  ['Not yet overdue', supplier.not_yet_overdue_paise],
                  ['1–30 days', supplier.overdue_1_30_paise],
                  ['31–60 days', supplier.overdue_31_60_paise],
                  ['61–90 days', supplier.overdue_61_90_paise],
                  ['91+ days', supplier.overdue_91_plus_paise],
                ].map(([label, value]) => (
                  <div key={String(label)}>
                    <dt className="text-caption text-ink-muted">
                      {t(String(label))}
                    </dt>
                    <dd>{money(Number(value))}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-caption">
                {t(
                  '{open} open differences · {payee} payee mismatches · {fulfilled} of {eligible} on time; {excluded} excluded',
                  {
                    open: supplier.open_difference_count,
                    payee: supplier.payee_difference_count,
                    fulfilled: supplier.on_time_fulfilled_count,
                    eligible: supplier.on_time_eligible_count,
                    excluded: supplier.on_time_excluded_count,
                  },
                )}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p>{t('No suppliers to review.')}</p>
      )}
    </Card>
  );
}
