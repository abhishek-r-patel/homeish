// Show society-wide gate facts, corrections and bounded audited comparison tools.
import {
  GateActivityFilters,
  GateActivityPagination,
} from '@/components/gate-activity/filters';
import { GateActivityTimeline } from '@/components/gate-activity/timeline';
import { GateCorrectionControls } from '@/components/gate-activity/corrections';
import { GateActivityReports } from '@/components/gate-activity/reports';
import { getGateActivity } from '@/core/gate-activity/operations';
import { getGateCorrections } from '@/core/gate-activity/corrections';
import { getGateSummary } from '@/core/gate-activity/reports';
import { getGateReportPreference } from '@/core/gate-activity/reports';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { authorizeRequest } from '@/core/permissions/authorize';
import { createRequestId } from '@/core/errors';
import {
  decideGateCorrectionAction,
  saveGateReportPreferenceAction,
} from './actions';

export const metadata = {
  title: 'Gate Activity | Homeish',
  robots: { index: false, follow: false },
};

export default async function AdminGateActivityPage({
  searchParams,
}: {
  searchParams: Promise<{
    unit?: string | string[];
    days?: string | string[];
    source?: string | string[];
    offset?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const context = await buildRequestContext(createRequestId());
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'gate:manage',
  });
  if (!context.societyId) throw new Error('Society is required.');
  const units = await context.db
    .from('units')
    .select('id, number')
    .eq('society_id', context.societyId)
    .eq('active', true)
    .order('number');
  if (units.error) throw new Error('Could not load gate filter units.');
  const days = [7, 30, 90].includes(Number(params.days))
    ? (Number(params.days) as 7 | 30 | 90)
    : 30;
  const source = ['visitor', 'delivery', 'staff', 'helper'].includes(
    String(params.source ?? ''),
  )
    ? (params.source as 'visitor' | 'delivery' | 'staff' | 'helper')
    : null;
  const requestedUnit =
    typeof params.unit === 'string' &&
    units.data.some(({ id }) => id === params.unit)
      ? params.unit
      : null;
  const to = new Date();
  const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000);
  const offset = Math.min(
    10_000,
    Math.max(0, Math.floor(Number(params.offset ?? 0)) || 0),
  );
  const [events, corrections, summary, reportPreference] = await Promise.all([
    getGateActivity({
      unitId: requestedUnit,
      from: from.toISOString(),
      to: to.toISOString(),
      sourceKind: source,
      limit: 100,
      offset,
    }),
    getGateCorrections(requestedUnit),
    getGateSummary({
      unitId: requestedUnit,
      days,
      sourceKind: source,
    }),
    getGateReportPreference(),
  ]);
  return (
    <section className="grid gap-space-5">
      <header>
        <h1 className="text-title font-semibold">Gate Activity</h1>
        <p className="text-body text-ink-muted">
          Review society requests, decisions and actual recorded movements.
        </p>
      </header>
      <GateActivityFilters
        unitOptions={units.data}
        selectedUnit={requestedUnit}
        days={days}
        sourceKind={source}
      />
      <GateActivityReports
        summary={summary}
        allowExport
        preference={reportPreference}
        preferenceAction={saveGateReportPreferenceAction}
      />
      <GateCorrectionControls
        corrections={corrections}
        action={decideGateCorrectionAction}
      />
      <GateActivityTimeline events={events} corrections={corrections} />
      <GateActivityPagination
        offset={offset}
        hasNext={events.length === 100}
        selectedUnit={requestedUnit}
        days={days}
        sourceKind={source}
      />
    </section>
  );
}
