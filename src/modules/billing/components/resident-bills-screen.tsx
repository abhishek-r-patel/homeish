// Resident billing home: amount due, bills, unit ledger and receipts.
import { Banner, EmptyState } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage, type MessageValues } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { ResidentBillsTotalCard } from '@/modules/billing/components/resident-total-card';
import { ChequeReview } from '@/modules/billing/components/cheque-review';
import { textLinkClass } from '@/modules/billing/components/styles';
import {
  BillsTable,
  LedgerTable,
  PaymentsTable,
} from '@/modules/billing/components/tables';
import { todayInTimeZone } from '@/modules/billing/server/format';
import { getResidentBilling } from '@/modules/billing/server/operations';
import {
  residentNextDueDate,
  residentOutstandingTotal,
} from '@/modules/billing/server/resident-summary';
import Link from 'next/link';

const TABS = [
  { id: 'bills', label: 'Bills' },
  { id: 'ledger', label: 'Ledger' },
  { id: 'payments', label: 'Payments & Receipts' },
  { id: 'cheques', label: 'Cheques' },
] as const;

type TabId = (typeof TABS)[number]['id'];

function formatBillDate(value: string, locale: Locale) {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return formatLocalizedDate(new Date(Date.UTC(year, month - 1, day)), locale, {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
    year: 'numeric',
  });
}

export async function ResidentBillsScreen({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: MessageValues) =>
    translateMessage(locale, source, values);
  const params = await searchParams;
  const tab: TabId = TABS.find((item) => item.id === params.tab)?.id ?? 'bills';
  const billing = await getResidentBilling();
  const today = todayInTimeZone(billing.timezone);

  if (billing.units.length === 0) {
    return (
      <section className="grid gap-space-5">
        <h1 className="text-title font-semibold">{t('Bills')}</h1>
        <EmptyState
          description={t(
            'You are not linked to an active {unit}. Contact the society office if this is wrong.',
            { unit: billing.unitLabel.toLowerCase() },
          )}
          title={t('No Bills to Show')}
        />
      </section>
    );
  }

  const outstanding = residentOutstandingTotal(billing.outstanding);
  const nextDue = residentNextDueDate(billing.outstanding);
  const overdue = nextDue !== null && nextDue < today;
  const awaiting = billing.payments.filter(
    (payment) => payment.status === 'awaiting_confirmation',
  );
  const awaitingPaise = awaiting.reduce(
    (sum, payment) => sum + BigInt(payment.amount_paise),
    BigInt(0),
  );
  const latest = billing.payments[0];
  const rejected = latest?.status === 'rejected' ? latest : null;
  const canPay = !billing.suspended && billing.paymentDetails !== null;
  const unitName = (unitId: string) =>
    `${billing.unitLabel} ${billing.units.find((unit) => unit.id === unitId)?.number ?? ''}`.trim();

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Bills')}</h1>
        <p className="text-body text-ink-muted">
          {t('Maintenance bills, fines and receipts for {units}.', {
            units: billing.units.map((unit) => unit.number).join(', '),
          })}
        </p>
      </header>
      {billing.suspended ? (
        <Banner tone="info">
          {t('This society is suspended. Billing information is read-only.')}
        </Banner>
      ) : null}
      {rejected ? (
        <Banner
          action={
            canPay ? (
              <Link
                className={textLinkClass}
                href={`/bills/pay?resubmit=${rejected.id}`}
              >
                {t('Resubmit')}
              </Link>
            ) : undefined
          }
          title={t('Payment Rejected')}
          tone="danger"
        >
          {t('{amount} submitted on {date} was rejected', {
            amount: formatLocalizedCurrency(rejected.amount_paise, locale),
            date: formatBillDate(rejected.paid_on, locale),
          })}
          {rejected.reject_reason ? `: ${rejected.reject_reason}` : '.'}
        </Banner>
      ) : null}
      <ResidentBillsTotalCard
        amount={formatLocalizedCurrency(outstanding, locale)}
        awaitingLine={
          awaiting.length
            ? t('{amount} awaiting society confirmation.', {
                amount: formatLocalizedCurrency(awaitingPaise, locale),
              })
            : undefined
        }
        dueLine={
          nextDue
            ? overdue
              ? t('Overdue since {date}', {
                  date: formatBillDate(nextDue, locale),
                })
              : t('Next due {date}', {
                  date: formatBillDate(nextDue, locale),
                })
            : t('You are all paid up.')
        }
        label={t('Amount Due')}
        missingPaymentDetails={
          outstanding > BigInt(0) && !billing.paymentDetails
            ? t(
                'The society has not added UPI payment details yet. Pay at the society office.',
              )
            : undefined
        }
        overdue={overdue}
        payHref={outstanding > BigInt(0) && canPay ? '/bills/pay' : undefined}
        payLabel={t('Pay Now')}
      />
      <nav aria-label={t('Billing sections')} className="overflow-x-auto">
        <ul className="flex min-w-max gap-space-1 border-b border-rule">
          {TABS.map((item) => {
            const active = item.id === tab;
            return (
              <li key={item.id}>
                <Link
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-12 items-center border-b-2 px-space-4 text-body-strong focus-visible:outline-2 focus-visible:outline-focus ${active ? 'border-brand text-brand' : 'border-transparent text-ink-muted hover:text-ink'}`}
                  href={`/bills?tab=${item.id}`}
                  scroll={false}
                >
                  {t(item.label)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {tab === 'bills' ? (
        <BillsTable
          bills={billing.bills}
          caption={t('Your Bills')}
          hrefBase="/bills"
          showUnit={billing.units.length > 1}
          today={today}
        />
      ) : null}
      {tab === 'ledger'
        ? billing.ledgers.map((ledger) => (
            <Card
              key={ledger.unitId}
              title={t('{unit} Ledger', { unit: unitName(ledger.unitId) })}
            >
              <LedgerTable
                caption={t('{unit} Ledger', { unit: unitName(ledger.unitId) })}
                entries={ledger.entries}
                timeZone={billing.timezone}
              />
            </Card>
          ))
        : null}
      {tab === 'payments' ? (
        <PaymentsTable
          caption={t('Your Payments')}
          payments={billing.payments}
          showUnit={billing.units.length > 1}
        />
      ) : null}
      {tab === 'cheques' ? (
        <ChequeReview
          canManage={false}
          canReport
          cheques={billing.cheques}
          today={today}
          units={billing.units}
        />
      ) : null}
    </section>
  );
}
