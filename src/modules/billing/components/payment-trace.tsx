// Show read-only receipt, credit and Accounts evidence for a unit payment.
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';
import type { Locale } from '@/core/i18n/locale';
import type { PaymentTrace } from '../server/payment-trace';
import { billingDate, billingMoney } from './presentation';

export function PaymentTracePanel({
  locale,
  traces,
}: {
  locale: Locale;
  traces: readonly PaymentTrace[];
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  if (traces.length === 0) {
    return (
      <p className="text-body text-ink-muted">
        {t('No confirmed payment evidence to trace for this unit.')}
      </p>
    );
  }
  return (
    <ul aria-label={t('Payment investigation')} className="grid gap-space-4">
      {traces.map((trace) => (
        <li key={trace.payment_id}>
          <Card
            title={t('Receipt {number}', {
              number: trace.payment.receipt_no ?? t('not issued'),
            })}
          >
            <div className="grid gap-space-3">
              <p className="text-body">
                {billingMoney(trace.payment.amount_paise, locale)} ·{' '}
                {billingDate(trace.payment.paid_on, locale)}
              </p>
              {trace.unresolved.length ? (
                <Banner title={t('Evidence needs review')} tone="warning">
                  {trace.unresolved.map((item) => t(item)).join(' · ')}
                </Banner>
              ) : null}
              <dl className="grid grid-cols-1 gap-space-2 sm:grid-cols-3">
                <div>
                  <dt className="text-caption text-ink-muted">
                    {t('Allocated')}
                  </dt>
                  <dd>{billingMoney(trace.allocated_paise, locale)}</dd>
                </div>
                <div>
                  <dt className="text-caption text-ink-muted">
                    {t('Unused Credit')}
                  </dt>
                  <dd>{billingMoney(trace.unused_credit_paise, locale)}</dd>
                </div>
                <div>
                  <dt className="text-caption text-ink-muted">
                    {t('Later Credit Use')}
                  </dt>
                  <dd>
                    {trace.later_credit_use.length
                      ? t('{count} bill(s)', {
                          count: trace.later_credit_use.length,
                        })
                      : t('None')}
                  </dd>
                </div>
              </dl>
              <div className="grid gap-space-2">
                <h3 className="font-semibold">{t('Bill Allocations')}</h3>
                {trace.allocations.length ? (
                  <ul className="grid gap-space-1">
                    {trace.allocations.map((item) => (
                      <li
                        className="flex justify-between gap-space-3"
                        key={item.bill_id}
                      >
                        <span>{item.bill_title}</span>
                        <span>{billingMoney(item.amount_paise, locale)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-ink-muted">
                    {t('No bills were allocated.')}
                  </p>
                )}
              </div>
              {trace.book_access === 'unavailable' ? (
                <p className="text-caption text-ink-muted">
                  {t('Accounts detail is not available under this permission.')}
                </p>
              ) : trace.book_entries.length ? (
                <ul className="grid gap-space-2">
                  {trace.book_entries.map((entry) => (
                    <li className="text-caption" key={entry.id}>
                      {entry.account_name} ·{' '}
                      {billingDate(entry.entry_date, locale)} ·{' '}
                      {billingMoney(entry.amount_paise, locale)}
                      {entry.month_closed ? ` · ${t('Closed month')}` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-caption text-ink-muted">
                  {t('No Accounts posting is recorded.')}
                </p>
              )}
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}
