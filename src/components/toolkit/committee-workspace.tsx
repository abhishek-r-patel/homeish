// Compose the P81 register, selected handover, reviews and private downloads.
'use client';
import type { ToolkitMemberOption } from '@/core/toolkit/action-plan-validation';
import type {
  CommitteeCustodyChecks,
  CommitteeRegisterView,
  CommitteeSettingsView,
  CommitteeTransferList,
  CommitteeTransferView,
} from '@/core/toolkit/committee-schemas';
import type { CommitteeDocumentOption } from '@/core/toolkit/committee-inventory';
import {
  CommitteeDownloads,
  type CommitteeDownloadActions,
  type CommitteeReceiptSummary,
  type CommitteeReleaseView,
} from './committee-downloads';
import {
  CommitteeHandover,
  type CommitteeHandoverActions,
} from './committee-handover';
import {
  CommitteeRegister,
  type CommitteeRegisterActions,
} from './committee-register';
import {
  CommitteeReview,
  type CommitteeReviewActions,
} from './committee-review';

export interface CommitteeWorkspaceActions {
  register: CommitteeRegisterActions;
  handover: CommitteeHandoverActions;
  review: CommitteeReviewActions;
  downloads: CommitteeDownloadActions;
}

export function CommitteeWorkspace({
  register,
  transfers,
  settings,
  custody,
  members,
  selected,
  receipts,
  releases,
  documents,
  meetingActions,
  actions,
}: {
  register: CommitteeRegisterView;
  transfers: CommitteeTransferList;
  settings: CommitteeSettingsView;
  custody: CommitteeCustodyChecks;
  members: ToolkitMemberOption[];
  selected: CommitteeTransferView | null;
  receipts: CommitteeReceiptSummary[];
  releases: CommitteeReleaseView[];
  documents: CommitteeDocumentOption[];
  meetingActions: { id: string; label: string }[];
  actions: CommitteeWorkspaceActions;
}) {
  return (
    <div className="grid min-w-0 gap-space-7">
      <CommitteeRegister
        actions={actions.register}
        members={members}
        register={register}
        transfers={transfers}
      />
      {selected ? (
        <>
          <CommitteeHandover
            actions={actions.handover}
            documents={documents}
            meetingActions={meetingActions}
            members={members}
            transfer={selected}
          />
          <CommitteeDownloads
            actions={actions.downloads}
            receipts={receipts}
            releases={releases}
            transfer={selected}
          />
        </>
      ) : null}
      <CommitteeReview
        actions={actions.review}
        custody={custody}
        settings={settings}
      />
    </div>
  );
}
