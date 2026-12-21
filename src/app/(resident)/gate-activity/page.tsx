// Show one resident's eligible flat gate activity and bounded family sharing.
import { ErrorPanel } from '@/components/ui/feedback';
import {
  GateActivityFilters,
  GateActivityPagination,
} from '@/components/gate-activity/filters';
import { GateSharingControls } from '@/components/gate-activity/sharing';
import { GateActivityTimeline } from '@/components/gate-activity/timeline';
import { getGateActivity } from '@/core/gate-activity/operations';
import { getGateCorrections } from '@/core/gate-activity/corrections';
import {
  getGateShareCandidates,
  getGateShares,
} from '@/core/gate-activity/sharing';
import { getGateSummary } from '@/core/gate-activity/reports';
import { getHouseholdFlatEligibility } from '@/core/toolkit/household-eligibility';
import { getResidentFlatOptions } from '@/core/home/workspace-operations';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { createRequestId } from '@/core/errors';
import {
  createGateShareAction,
  flagGateActivityAction,
  revokeGateShareAction,
} from './actions';
import { GateActivityReports } from '@/components/gate-activity/reports';

export const metadata = {
  title: 'My Flat Activity | Homeish',
  robots: { index: false, follow: false },
};

export default async function MyGateActivityPage({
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
  if (!context.societyId || !context.roles.includes('resident')) {
    return (
      <ErrorPanel
        title="Gate Activity Access Is Restricted"
        message="Use an active resident membership for the current society."
      />
    );
  }
  const flats = (await getResidentFlatOptions(context, context.societyId))
    .filter((flat) => flat.unit_id !== null)
    .map((flat) => ({ id: flat.unit_id!, number: flat.label }));
  const requestedUnit =
    typeof params.unit === 'string' &&
    flats.some(({ id }) => id === params.unit)
      ? params.unit
      : flats.find((flat) => flat.id)?.id;
  if (!requestedUnit) {
    return (
      <ErrorPanel
        title="No Eligible Flat"
        message="No active flat link is available for this membership."
      />
    );
  }
  const days = [7, 30, 90].includes(Number(params.days))
    ? (Number(params.days) as 7 | 30 | 90)
    : 30;
  const source = ['visitor', 'delivery', 'staff', 'helper'].includes(
    String(params.source ?? ''),
  )
    ? (params.source as 'visitor' | 'delivery' | 'staff' | 'helper')
    : null;
  const to = new Date();
  const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000);
  const offset = Math.min(
    10_000,
    Math.max(0, Math.floor(Number(params.offset ?? 0)) || 0),
  );
  const [eligibility, shares] = await Promise.all([
    getHouseholdFlatEligibility(requestedUnit),
    getGateShares(),
  ]);
  const shared = shares.some(
    (share) =>
      share.unitId === requestedUnit &&
      share.isRecipient &&
      share.status === 'active',
  );
  if (!eligibility?.canRead && !shared) {
    return (
      <ErrorPanel
        title="Gate History Is Unavailable"
        message="Verify the owner-residence decision, active tenancy or a current bounded family share."
      />
    );
  }
  const [events, corrections, summary, candidates] = await Promise.all([
    getGateActivity({
      unitId: requestedUnit,
      from: from.toISOString(),
      to: to.toISOString(),
      sourceKind: source,
      limit: 100,
      offset,
    }),
    getGateCorrections(requestedUnit),
    eligibility?.canRead
      ? getGateSummary({
          unitId: requestedUnit,
          days,
          sourceKind: source,
        })
      : Promise.resolve(null),
    eligibility?.canShare
      ? getGateShareCandidates(requestedUnit)
      : Promise.resolve([]),
  ]);
  return (
    <section className="grid gap-space-5">
      <header>
        <h1 className="text-title font-semibold">My Flat Activity</h1>
        <p className="text-body text-ink-muted">
          Review requests, decisions and actual recorded movements separately.
        </p>
      </header>
      <GateActivityFilters
        unitOptions={flats}
        selectedUnit={requestedUnit}
        days={days}
        sourceKind={source}
      />
      <GateActivityTimeline
        events={events}
        corrections={corrections}
        flagAction={flagGateActivityAction}
      />
      <GateActivityPagination
        offset={offset}
        hasNext={events.length === 100}
        selectedUnit={requestedUnit}
        days={days}
        sourceKind={source}
      />
      {summary ? <GateActivityReports summary={summary} /> : null}
      {eligibility?.canShare ? (
        <GateSharingControls
          unitId={requestedUnit}
          candidates={candidates}
          shares={shares.filter(
            (share) => share.unitId === requestedUnit && !share.isRecipient,
          )}
          createAction={createGateShareAction}
          revokeAction={revokeGateShareAction}
        />
      ) : null}
    </section>
  );
}
