// Render the P42 spend rows, monthly detail and category breakdowns.
import { Card } from '@/components/ui/data-display';
import type { getExpenseVendorSpend } from '@/modules/expense/server/book-read-operations';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

export function VendorSpendRowsSection({
  locale,
  report,
}: {
  locale: Locale;
  report: Awaited<ReturnType<typeof getExpenseVendorSpend>>;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      <Card
        title={t('By vendor or payee')}
        description={t(
          'High share means 40% or more of this report. It is a reporting signal, not a finding.',
        )}
      >
        {report.rows.length ? (
          <ul className="grid gap-space-3">
            {report.rows.map((row) => (
              <li
                key={row.key}
                className="grid min-w-0 gap-space-3 rounded-md border border-rule p-space-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-space-3">
                  <div>
                    <h2 className="text-body-strong">
                      {row.vendor_name ?? row.payee}
                    </h2>
                    <p className="text-caption text-ink-muted">
                      {row.vendor_name
                        ? t('Linked vendor')
                        : t('Not linked to a vendor')}
                    </p>
                  </div>
                  <p className="tabular-nums">
                    {formatLocalizedCurrency(row.total_paise, locale)}
                  </p>
                </div>
                <p>
                  {t('Share {share}%', {
                    share: (row.share_bp / 100).toFixed(1),
                  })}
                  {' · '}
                  {t('{months} active month(s)', {
                    months: row.active_months,
                  })}
                  {' · '}
                  {t('Average')}{' '}
                  {formatLocalizedCurrency(
                    row.average_per_active_month_paise,
                    locale,
                  )}
                  {row.high_share ? ` · ${t('High share')}` : ''}
                </p>
                {report.vendor_enabled ? (
                  <p>
                    {t('Approved quotes — not payments')}:{' '}
                    {formatLocalizedCurrency(
                      row.approved_quote_paise ?? 0,
                      locale,
                    )}
                  </p>
                ) : null}
                <div className="grid gap-space-2 medium:grid-cols-2">
                  <details>
                    <summary className="cursor-pointer">
                      {t('Month by month')}
                    </summary>
                    <ul className="mt-space-2 grid gap-space-1">
                      {row.months.map((month) => (
                        <li
                          key={month.month}
                          className="flex justify-between gap-space-3"
                        >
                          <span>{month.month.slice(0, 7)}</span>
                          <span className="tabular-nums">
                            {formatLocalizedCurrency(
                              month.amount_paise,
                              locale,
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                  <details>
                    <summary className="cursor-pointer">
                      {t('Category breakdown')}
                    </summary>
                    <ul className="mt-space-2 grid gap-space-1">
                      {row.categories.map((category) => (
                        <li
                          key={category.category_id}
                          className="flex justify-between gap-space-3"
                        >
                          <span>{category.category_name}</span>
                          <span className="tabular-nums">
                            {formatLocalizedCurrency(
                              category.amount_paise,
                              locale,
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('No posted expenditure matches this report.')}</p>
        )}
      </Card>
    </>
  );
}
