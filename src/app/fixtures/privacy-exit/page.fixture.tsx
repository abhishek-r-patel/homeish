// Exercise private cases, storage holds and society-copy controls with synthetic data.
'use client';
import { useState } from 'react';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { Banner } from '@/components/ui/feedback';
import {
  PrivacyOwnControls,
  SocietyExitControls,
  StoragePrivacyControls,
  type PrivacyAdminActions,
  type PrivacyOwnActions,
} from '@/components/toolkit/privacy-exit';
import type {
  ExitRequest,
  PreservationHold,
  PrivacyWorkspace,
  StorageSummary,
} from '@/core/schemas/privacy-exit';

const syntheticAction: ModuleFormAction = async () => ({
  ok: true,
  message: 'Synthetic privacy action saved. Nothing left this fixture.',
});
const ownActions: PrivacyOwnActions = {
  openCase: syntheticAction,
  saveContactConsent: syntheticAction,
  nominateReviewer: syntheticAction,
  respondNomination: syntheticAction,
};
const adminActions: PrivacyAdminActions = {
  hold: syntheticAction,
  extendHold: syntheticAction,
  decideCase: syntheticAction,
  assignCase: syntheticAction,
  saveExit: syntheticAction,
  releaseExit: syntheticAction,
  prepareInventory: syntheticAction,
  recheckInventory: syntheticAction,
  revokeRelease: syntheticAction,
  recordReceipt: syntheticAction,
  replaceCustodian: syntheticAction,
  drill: syntheticAction,
};
const privacy: PrivacyWorkspace = {
  cases: [
    {
      id: 'f0000000-0000-4000-8000-000000000811',
      case_kind: 'directory_protection',
      subject_type: 'identity',
      reason_category: 'privacy',
      narrative: null,
      status: 'reviewing',
      close_outcome: null,
      opened_at: '2026-12-19T03:30:00.000Z',
      closed_at: null,
      version: 1,
      is_mine: true,
    },
  ],
  nominations: [],
};
const storage: StorageSummary = {
  society_id: 'f0000000-0000-4000-8000-000000000801',
  capacity_bytes: '100000000000',
  capacity_reviewed_on: '2026-12-19',
  unknown_ownership_count: 0,
  threshold_events: [],
  snapshots: [
    {
      society_id: 'f0000000-0000-4000-8000-000000000801',
      bucket: 'visitor-photos',
      category: 'visitor',
      object_count: 12,
      size_bytes: '12000000',
      missing_reference_count: 1,
      measured_on: '2026-12-19',
    },
  ],
};
const holds: PreservationHold[] = [
  {
    id: 'f0000000-0000-4000-8000-000000000821',
    source_kind: 'visitor_entry',
    source_id: 'f0000000-0000-4000-8000-000000000822',
    reason: 'Preserve one ordinary visitor entry for a dispute.',
    starts_on: '2026-12-19',
    ends_on: '2027-01-18',
    extension_count: 0,
    status: 'active',
    version: 1,
  },
];
const exits: ExitRequest[] = [
  {
    id: 'f0000000-0000-4000-8000-000000000831',
    recipient_name: 'Synthetic incoming officer',
    destination: 'Encrypted local destination',
    scope: { books: true, documents: true },
    cutoff_on: '2026-12-19',
    status: 'prepared',
    membership_id: 'f0000000-0000-4000-8000-000000000811',
    is_custodian: true,
    version: 2,
  },
];

export default function PrivacyExitFixturePage() {
  const [role, setRole] = useState<'resident' | 'admin'>('resident');
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-content-default gap-space-5 px-space-4 py-space-6">
      <Banner title="Synthetic privacy and exit fixture" tone="info">
        Aggregate storage, private cases and bounded copy controls only. No
        hosted files, downloads, deletion or notifications.
      </Banner>
      <h1 className="text-title font-semibold">Privacy and Society Records</h1>
      <SelectInput
        id="privacy-fixture-role"
        label="Privacy fixture role"
        value={role}
        options={[
          { value: 'resident', label: 'resident' },
          { value: 'admin', label: 'admin' },
        ]}
        onChange={(event) =>
          setRole(event.currentTarget.value === 'admin' ? 'admin' : 'resident')
        }
      />
      {role === 'resident' ? (
        <PrivacyOwnControls
          workspace={privacy}
          exitRequests={exits}
          actions={ownActions}
        />
      ) : (
        <>
          <StoragePrivacyControls
            storage={storage}
            holds={holds}
            workspace={privacy}
            actions={adminActions}
          />
          <SocietyExitControls requests={exits} actions={adminActions} />
        </>
      )}
    </main>
  );
}
