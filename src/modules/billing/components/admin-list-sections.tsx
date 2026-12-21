// Render paginated Billing bill, payment and fine sections for admins.

import { Card } from '@/components/ui/record-display';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import {
  listBillingBills,
  listBillingPayments,
  listBillingUnits,
  listBillingCheques,
} from '@/modules/billing/server/operations';
import Link from 'next/link';
import { AddFineForm, RecordPaymentButton } from './payment-recording';
import { PaymentReviewQueue } from './payment-review';
import { ChequeReview } from './cheque-review';
import { primaryLinkClass, textLinkClass } from './styles';
import { BillsTable, PaymentsTable } from './tables';

type TabId =
  | 'bills'
  | 'payments'
  | 'fines'
  | 'reports'
  | 'estimate'
  | 'payment-plans'
  | 'recovery'
  | 'collection-efficiency'
  | 'dues-follow-up'
  | 'charge-types'
  | 'payment-settings';
const PAGE_SIZE = 25;
export async function Pager({
  hasNext,
  page,
  tab,
}: {
  hasNext: boolean;
  page: number;
  tab: TabId;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  if (page === 1 && !hasNext) return null;
  return (
    <nav aria-label={t('Pagination')} className="flex gap-space-4">
      {page > 1 ? (
        <Link
          className={textLinkClass}
          href={`/admin/billing?tab=${tab}&page=${page - 1}`}
        >
          {t('← Previous')}
        </Link>
      ) : null}
      <span className="inline-flex items-center text-body text-ink-muted">
        {t('Page')} {formatLocalizedNumber(page, locale)}
      </span>
      {hasNext ? (
        <Link
          className={textLinkClass}
          href={`/admin/billing?tab=${tab}&page=${page + 1}`}
        >
          {t('Next →')}
        </Link>
      ) : null}
    </nav>
  );
}

export async function BillsSection({
  canManage,
  page,
  today,
}: {
  canManage: boolean;
  page: number;
  today: string;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const bills = await listBillingBills(page, PAGE_SIZE);
  return (
    <Card
      description={t(
        'Open a bill to download its PDF, view the unit ledger, waive an amount or cancel it.',
      )}
      title={t('Bills')}
    >
      <div className="grid gap-space-4">
        {canManage ? (
          <div>
            <Link className={primaryLinkClass} href="/admin/billing/generate">
              {t('Generate Bills')}
            </Link>
          </div>
        ) : null}
        <BillsTable
          bills={bills}
          caption={t('Society Bills')}
          hrefBase="/admin/billing/bills"
          showUnit
          today={today}
        />
        <Pager hasNext={bills.length === PAGE_SIZE} page={page} tab="bills" />
      </div>
    </Card>
  );
}

export async function PaymentsSection({
  canManage,
  page,
  staleDays,
  today,
}: {
  canManage: boolean;
  page: number;
  staleDays: number;
  today: string;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const [pending, recent, units, cheques] = await Promise.all([
    listBillingPayments(1, 100, 'awaiting_confirmation'),
    listBillingPayments(page, PAGE_SIZE),
    canManage ? listBillingUnits() : Promise.resolve([]),
    listBillingCheques(),
  ]);
  return (
    <div className="grid gap-space-5">
      <Card
        description={t(
          'Check each UPI reference against the society bank statement before confirming. Payments waiting {days} days or more are flagged.',
          { days: formatLocalizedNumber(staleDays, locale) },
        )}
        title={t('Awaiting Confirmation ({count})', {
          count: formatLocalizedNumber(pending.length, locale),
        })}
      >
        <PaymentReviewQueue
          canManage={canManage}
          payments={pending}
          staleDays={staleDays}
          today={today}
        />
      </Card>
      <Card
        description={t('Confirmed payments include a downloadable receipt.')}
        title={t('All Payments')}
      >
        <div className="grid gap-space-4">
          {canManage ? (
            <div className="grid justify-items-start gap-space-3">
              <RecordPaymentButton today={today} units={units} />
            </div>
          ) : null}
          <PaymentsTable
            caption={t('Society Payments')}
            payments={recent}
            showUnit
          />
          <Pager
            hasNext={recent.length === PAGE_SIZE}
            page={page}
            tab="payments"
          />
        </div>
      </Card>
      <Card
        description={t(
          'Reported, received, deposited and bank credit remain separate. A pending cheque never appears as a paid receipt.',
        )}
        title={t('Cheques and Bank Outcomes')}
      >
        <ChequeReview
          canManage={canManage}
          cheques={cheques}
          today={today}
          units={units}
        />
      </Card>
    </div>
  );
}

export async function FinesSection({
  canManage,
  today,
}: {
  canManage: boolean;
  today: string;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const [units, bills] = await Promise.all([
    canManage ? listBillingUnits() : Promise.resolve([]),
    listBillingBills(1, 100),
  ]);
  const fines = bills.filter((bill) => bill.kind !== 'regular');
  return (
    <div className="grid gap-space-5">
      {canManage ? (
        <Card
          description={t(
            'Fines are billed immediately and residents of the unit are notified.',
          )}
          title={t('Add Fine')}
        >
          <AddFineForm today={today} units={units} />
        </Card>
      ) : null}
      <Card
        description={t('Recent fines and automatic late fees.')}
        title={t('Fines and Late Fees')}
      >
        <BillsTable
          bills={fines}
          caption={t('Fines and Late Fees')}
          hrefBase="/admin/billing/bills"
          showUnit
          today={today}
        />
      </Card>
    </div>
  );
}
