// Exercise private Away scheduling and exact caretaker controls.
'use client';
import { useState } from 'react';
import { Banner } from '@/components/ui/feedback';
import { SelectInput } from '@/components/ui/select-input';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { AwayScheduleControls } from '@/components/away/schedule';
import { AwayVisitControls } from '@/components/away/visits';
import { AwayRequestControls } from '@/components/away/requests';
import { AwaySettingsControls } from '@/components/away/settings';
import { AwayScheduleReviewControls } from '@/components/away/review';
import { AwayNeighbourInvitationControls } from '@/components/away/invitation';

const action: ModuleFormAction = async () => ({
  ok: true,
  message: 'Synthetic Away action saved. Nothing left this fixture.',
});
const reviewAction: ModuleFormAction = async () => ({
  ok: true,
  message: 'Synthetic exact Away review is ready.',
  data: {
    periods: [
      {
        startsAt: '2027-01-20T09:00:00+05:30',
        endsAt: '2027-01-22T18:00:00+05:30',
      },
    ],
    existingPeriods: [],
    continuousDays: 2.38,
    proposedDays: 2.38,
    requiresExtension: false,
    current: false,
    nextStart: '2027-01-20T09:00:00+05:30',
    sources: {
      visitorPasses: 1,
      frequentVisitors: 0,
      pendingDeliveries: 1,
    },
    sourceOptions: {
      visitorPasses: [
        {
          id: 'f0000000-0000-4000-8000-000000001108',
          name: 'Synthetic guest',
          startsAt: '2027-01-20T08:00:00+05:30',
          endsAt: '2027-01-21T20:00:00+05:30',
        },
      ],
      frequentVisitors: [],
      workerPasses: [],
      pendingDeliveries: [
        {
          id: 'f0000000-0000-4000-8000-000000001109',
          name: 'Synthetic courier',
          deliveryType: 'parcel',
          respondBy: '2027-01-20T10:00:00+05:30',
        },
      ],
    },
    sourceVersions: {},
    fingerprint: '0123456789abcdef0123456789abcdef',
  },
});
const returnReviewAction: ModuleFormAction = async () => ({
  ok: true,
  data: {
    currentPeriods: [
      {
        id: 'f0000000-0000-4000-8000-000000001103',
        scheduleId: 'f0000000-0000-4000-8000-000000001102',
        startsAt: '2027-01-20T09:00:00+05:30',
        endsAt: '2027-01-22T18:00:00+05:30',
        version: 1,
      },
    ],
    nextStart: null,
    fingerprint: '0123456789abcdef0123456789abcdef',
  },
});
const privateInvitationAction: ModuleFormAction = async () => ({
  ok: true,
  message: 'Synthetic private neighbour invitation created.',
  data: {
    invitationId: 'f0000000-0000-4000-8000-000000001110',
    secret: 'synthetic-neighbour-secret',
  },
});
const unitId = 'f0000000-0000-4000-8000-000000001101';
const schedules = [
  {
    id: 'f0000000-0000-4000-8000-000000001102',
    unitId,
    repeatKind: 'once' as const,
    status: 'scheduled' as const,
    version: 1,
    periods: [
      {
        id: 'f0000000-0000-4000-8000-000000001103',
        startsAt: '2027-01-20T09:00:00+05:30',
        endsAt: '2027-01-22T18:00:00+05:30',
        status: 'scheduled' as const,
        version: 1,
      },
    ],
  },
];

export default function AwayFixturePage() {
  const [role, setRole] = useState<'resident' | 'admin'>('resident');
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-content-default gap-space-5 px-space-4 py-space-6">
      <Banner title="Synthetic Away fixture" tone="info">
        No real trip, person, pass or gate decision is included.
      </Banner>
      <h1 className="text-title font-semibold">Away</h1>
      <SelectInput
        id="away-fixture-role"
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
      {role === 'admin' ? (
        <AwaySettingsControls
          setting={{ enabled: true, version: 1 }}
          action={action}
        />
      ) : (
        <>
          <AwayRequestControls
            requests={[
              {
                requestType: 'helper',
                id: 'f0000000-0000-4000-8000-000000001104',
                unitNumber: 'A-101',
                startsAt: '2027-01-20T09:00:00+05:30',
                endsAt: '2027-01-20T10:00:00+05:30',
                expiresAt: '2027-01-20T08:03:00+05:30',
                version: 1,
              },
            ]}
            respondVisitAction={action}
            respondHelperAction={action}
          />
          <AwayScheduleControls
            unitId={unitId}
            timeZone="Asia/Kolkata"
            schedules={schedules}
            reviewAction={reviewAction}
            saveAction={action}
            cancelAction={action}
            returnAction={action}
          />
          <AwayScheduleReviewControls
            unitId={unitId}
            timeZone="Asia/Kolkata"
            schedules={schedules}
            reviewEditAction={reviewAction}
            saveEditAction={action}
            reviewReturnAction={returnReviewAction}
            returnAction={action}
          />
          <AwayVisitControls
            timeZone="Asia/Kolkata"
            schedules={schedules}
            visits={[
              {
                id: 'f0000000-0000-4000-8000-000000001107',
                periodId: 'f0000000-0000-4000-8000-000000001103',
                visitKind: 'neighbour',
                targetMembershipId: 'f0000000-0000-4000-8000-000000001105',
                targetStaffId: null,
                preapprovalId: null,
                startsAt: '2027-01-20T09:00:00+05:30',
                endsAt: '2027-01-20T10:00:00+05:30',
                status: 'pending',
                privacyConfirmationRequired: true,
                version: 1,
              },
            ]}
            candidates={{
              neighbours: [
                {
                  membershipId: 'f0000000-0000-4000-8000-000000001105',
                  name: 'Synthetic neighbour',
                  unitNumber: 'B-202',
                },
              ],
              helpers: [
                {
                  staffId: 'f0000000-0000-4000-8000-000000001106',
                  name: 'Synthetic helper',
                  staffCode: 'ABCD123456',
                },
              ],
              passes: [],
            }}
            saveAction={action}
            saveBatchAction={action}
            revokeAction={action}
            confirmPrivacyAction={action}
            issueInvitationAction={action}
          />
          <AwayNeighbourInvitationControls
            timeZone="Asia/Kolkata"
            schedules={schedules}
            invitations={[]}
            issueAction={privateInvitationAction}
            claimAction={action}
            confirmAction={action}
          />
        </>
      )}
    </main>
  );
}
