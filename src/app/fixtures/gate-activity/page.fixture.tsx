// Exercise gate activity roles with synthetic bounded records.
'use client';
import { useState } from 'react';
import { Banner } from '@/components/ui/feedback';
import { SelectInput } from '@/components/ui/select-input';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { GateActivityTimeline } from '@/components/gate-activity/timeline';
import { GateActivityPagination } from '@/components/gate-activity/filters';
import { GateDelegationControls } from '@/components/toolkit/owner-residence';
import { GateSharingControls } from '@/components/gate-activity/sharing';
import { GateCorrectionControls } from '@/components/gate-activity/corrections';
import { GateActivityReports } from '@/components/gate-activity/reports';
import { UnitOwnerResidenceControls } from '@/components/toolkit/owner-residence';

const syntheticAction: ModuleFormAction = async () => ({
  ok: true,
  message: 'Synthetic gate action saved. Nothing left this fixture.',
});
const unit = 'f0000000-0000-4000-8000-000000000911';
const event = {
  id: 'f0000000-0000-4000-8000-000000000912',
  societyId: 'f0000000-0000-4000-8000-000000000913',
  unitId: unit,
  unitNumber: 'A-101',
  sourceKind: 'visitor' as const,
  sourceId: 'f0000000-0000-4000-8000-000000000914',
  factKind: 'entered' as const,
  outcome: 'entered' as const,
  occurredAt: '2026-12-19T10:15:00+05:30',
  actorName: null,
  decisionMakerName: 'Synthetic resident',
  guardName: 'Synthetic guard',
  subjectName: 'Synthetic guest',
};
const correction = {
  id: 'f0000000-0000-4000-8000-000000000915',
  eventId: event.id,
  unitId: unit,
  reason: 'The displayed exit needs review.',
  resolution: null,
  status: 'pending' as const,
  version: 1,
};
const share = {
  id: 'f0000000-0000-4000-8000-000000000916',
  unitId: unit,
  unitNumber: 'A-101',
  recipientMembershipId: 'f0000000-0000-4000-8000-000000000917',
  recipientName: 'Synthetic adult',
  startsOn: '2026-11-19',
  endsOn: '2026-12-19',
  status: 'active' as const,
  version: 1,
  isRecipient: false,
};
const summary = {
  days: 30 as const,
  current: {
    events: 24,
    requests: 12,
    entries: 10,
    refusals: 2,
    unanswered: 0,
    notRecorded: 1,
    meanDecisionMinutes: 2.5,
  },
  previous: {
    events: 20,
    requests: 10,
    entries: 9,
    refusals: 1,
    unanswered: 1,
    notRecorded: 2,
    meanDecisionMinutes: 3,
  },
  bySource: [
    { label: 'visitor' as const, current: 12, previous: 10 },
    { label: 'delivery' as const, current: 8, previous: 7 },
  ],
  byGuard: [
    { label: 'Gate A', current: 14, previous: 11 },
    { label: 'Not attributed', current: 2, previous: 1 },
  ],
};

export default function GateActivityFixturePage() {
  const [role, setRole] = useState<'resident' | 'admin'>('resident');
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-content-default gap-space-5 px-space-4 py-space-6">
      <Banner title="Synthetic gate activity fixture" tone="info">
        No source records, people, exports or notifications are real.
      </Banner>
      <h1 className="text-title font-semibold">Gate Activity</h1>
      <SelectInput
        id="gate-fixture-role"
        name="role"
        label="Fixture role"
        defaultValue={role}
        options={[
          { value: 'resident', label: 'Resident' },
          { value: 'admin', label: 'Admin' },
        ]}
        onChange={(event) =>
          setRole(event.currentTarget.value === 'admin' ? 'admin' : 'resident')
        }
      />
      <GateActivityReports summary={summary} allowExport={role === 'admin'} />
      <GateActivityTimeline
        events={[event]}
        corrections={[correction]}
        flagAction={role === 'resident' ? syntheticAction : undefined}
      />
      <GateActivityPagination
        offset={0}
        hasNext
        selectedUnit={unit}
        days={30}
        sourceKind={null}
      />
      {role === 'resident' ? (
        <>
          <GateDelegationControls
            unitId="f0000000-0000-4000-8000-000000000919"
            unitNumber="B-202"
            candidates={[
              {
                membershipId: 'f0000000-0000-4000-8000-000000000920',
                name: 'Synthetic off-site owner',
              },
            ]}
            delegations={[]}
            action={syntheticAction}
          />
          <GateSharingControls
            unitId={unit}
            candidates={[
              {
                membershipId: share.recipientMembershipId,
                name: share.recipientName,
                relationship: 'family',
              },
            ]}
            shares={[share]}
            createAction={syntheticAction}
            revokeAction={syntheticAction}
          />
        </>
      ) : (
        <>
          <GateCorrectionControls
            corrections={[correction]}
            action={syntheticAction}
          />
          <UnitOwnerResidenceControls
            links={[
              {
                occupantLinkId: 'f0000000-0000-4000-8000-000000000918',
                unitId: unit,
                unitNumber: 'A-101',
                membershipId: share.recipientMembershipId,
                ownerName: 'Synthetic owner',
                isMine: false,
                startedOn: '2026-01-01',
                state: 'pending',
                proposedState: 'resident',
                effectiveOn: '2026-12-01',
                version: 1,
                decidedAt: '2026-12-19T09:00:00+05:30',
              },
            ]}
            action={syntheticAction}
          />
        </>
      )}
    </main>
  );
}
