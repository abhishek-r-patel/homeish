// Admin view of one unit's running billing ledger.
import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { LedgerTable } from '@/modules/billing/components/tables';
import { PaymentTracePanel } from '@/modules/billing/components/payment-trace';
import { PaymentCorrection } from '@/modules/billing/components/payment-correction';
import { TenantMoveInForm } from '@/modules/billing/components/tenant-move-in';
import { isUuid, todayInTimeZone } from '@/modules/billing/server/format';
import {
  getBillingAdminContext,
  getBillingLedger,
  listBillingUnits,
  listUnconfirmedTenantMoves,
  traceBillingPayment,
} from '@/modules/billing/server/operations';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const metadata = {
  title: 'Unit Ledger | Homeish',
  robots: { index: false, follow: false },
};

export default async function AdminUnitLedgerPage({
  params,
}: {
  params: Promise<{ unitId: string }>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const { unitId } = await params;
  if (!isUuid(unitId)) notFound();
  const [admin, entries, units] = await Promise.all([
    getBillingAdminContext(),
    getBillingLedger(unitId),
    listBillingUnits(),
  ]);
  const unit = units.find((item) => item.id === unitId);
  const name = `${admin.unitLabel} ${unit?.number ?? ''}`.trim();
  const pendingMoves = admin.canManage
    ? await listUnconfirmedTenantMoves(unitId)
    : [];
  const today = todayInTimeZone(admin.timezone);
  const traces = await Promise.all(
    [
      ...new Set(
        entries.flatMap((entry) =>
          entry.payment_id ? [entry.payment_id] : [],
        ),
      ),
    ].map(traceBillingPayment),
  );
  return (
    <section className="grid gap-space-5">
      <Link className="text-body text-brand underline" href="/admin/billing">
        ← {t('Billing')}
      </Link>
      <header className="grid gap-space-1">
        <h1 className="text-title font-semibold">
          {name} {t('ledger')}
        </h1>
        <p className="text-body text-ink-muted">
          {t(
            'Every bill, payment, waiver and adjustment with the running balance.',
          )}
        </p>
      </header>
      {pendingMoves.length ? (
        <Card
          title={t('Tenant Move-in Dates')}
          description={t(
            'Confirm the day the tenant actually moved in. This changes future bill calculations, not published bills or resident access.',
          )}
        >
          {pendingMoves.map((move) => (
            <TenantMoveInForm
              key={move.id}
              id={move.id}
              name={move.name}
              maxDate={move.ended_on ?? today}
            />
          ))}
        </Card>
      ) : null}
      <Card title={t('Ledger')}>
        <LedgerTable
          caption={t('{name} Ledger', { name })}
          entries={entries}
          timeZone={admin.timezone}
        />
      </Card>
      <Card
        title={t('Payment Investigation')}
        description={t(
          'Read-only evidence from the receipt, later credit use, Accounts and closed periods. This view does not approve a correction.',
        )}
      >
        <PaymentTracePanel locale={locale} traces={traces} />
      </Card>
      {admin.canManage
        ? traces.map((trace) => (
            <Card
              key={trace.payment_id}
              title={t('Correct Receipt {number}', {
                number: trace.payment.receipt_no ?? t('not issued'),
              })}
            >
              <PaymentCorrection today={today} trace={trace} units={units} />
            </Card>
          ))
        : null}
    </section>
  );
}
