// Show resident visitor requests, history, pre-approvals and frequent visitors.
import QRCode from 'qrcode';
import { ResidentFrequentVisitors } from '@/modules/visitor/components/resident-frequent';
import { ResidentVisitorHistory } from '@/modules/visitor/components/resident-history';
import { ResidentVisitorApprovals } from '@/modules/visitor/components/resident-approvals';
import { CallGate } from '@/modules/guards/components/call-gate';
import { listGateContacts } from '@/modules/guards/server/operations';
import { VisitorRealtimeRefresh } from '@/modules/visitor/components/realtime-refresh';
import {
  getVisitorRealtimeSocietyId,
  getVisitorSocietyDetails,
  listFrequentVisitors,
  listVisitorEntries,
  listVisitorPreApprovals,
  listVisitorUnits,
  requireVisitorResident,
  type VisitorPreApproval,
} from '@/modules/visitor/server/operations';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage, type MessageValues } from '@/core/i18n/messages';

export const metadata = {
  title: 'Visitors | Homeish',
  robots: { index: false, follow: false },
};

export default async function ResidentVisitorsPage() {
  const locale = await getRequestLocale();
  const t = (source: string, values?: MessageValues) =>
    translateMessage(locale, source, values);
  await requireVisitorResident();
  const [units, entries, societyId, society, gateContacts] = await Promise.all([
    listVisitorUnits('own'),
    listVisitorEntries('all'),
    getVisitorRealtimeSocietyId(),
    getVisitorSocietyDetails(),
    listGateContacts(),
  ]);
  const preApprovals = (
    await Promise.all(units.map((unit) => listVisitorPreApprovals(unit.id)))
  ).flat();
  const frequentByUnit = await Promise.all(
    units.map(async (unit) => ({
      unit,
      visitors: await listFrequentVisitors(unit.id),
    })),
  );
  const approvalCards = await Promise.all(
    preApprovals.map(async (approval: VisitorPreApproval) => ({
      approval,
      qrCode:
        approval.status === 'active' && !approval.is_expired
          ? await QRCode.toDataURL(approval.code, {
              errorCorrectionLevel: 'M',
              margin: 1,
              width: 192,
            })
          : null,
    })),
  );
  const pending = entries.filter((entry) => entry.status === 'pending');

  return (
    <section className="grid gap-space-5">
      <header className="flex flex-wrap items-start justify-between gap-space-3">
        <div className="grid gap-space-2">
          <h1 className="text-title font-semibold">{t('Visitors')}</h1>
          <p className="text-body text-ink-muted">
            {t(
              'Approve visitors at the gate and prepare one-time entry codes.',
            )}
          </p>
        </div>
        <CallGate contacts={gateContacts} />
      </header>
      <VisitorRealtimeRefresh societyId={societyId} />

      <ResidentVisitorApprovals pending={pending} units={units} />
      <ResidentFrequentVisitors frequentByUnit={frequentByUnit} units={units} />
      <ResidentVisitorHistory
        approvalCards={approvalCards}
        entries={entries}
        society={society}
      />
    </section>
  );
}
