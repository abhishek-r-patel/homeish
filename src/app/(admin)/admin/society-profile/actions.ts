// Save the society reference profile through the audited P35 operation.
'use server';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import { saveSocietyProfile } from '@/core/toolkit/operations';
import {
  circulateCommitteeTransfer,
  completeCommitteeTransfer,
  confirmCommitteeAccess,
  issueCommitteeReceipt,
  openCommitteeGap,
  openCommitteeTransfer,
  prepareCommitteeInventory,
  reassignCommitteeGap,
  replyCommitteeTransfer,
  resolveCommitteeGap,
  saveCommitteeAppointment,
  saveCommitteeInventoryItem,
  saveCommitteeSection,
  saveCommitteeTerm,
} from '@/core/toolkit/committee-operations';
import {
  decideCommitteeReview,
  prepareCommitteeRelease,
  previewCommitteeSetting,
  recordCommitteeCustody,
  revokeCommitteeRelease,
  saveCommitteeSetting,
  startCommitteeRelease,
} from '@/core/toolkit/committee-review-operations';

const ROUTE = '/admin/society-profile';

export async function saveSocietyProfileAction(form: FormData) {
  return runServerAction(ROUTE, async (requestId) => {
    await saveSocietyProfile(readModuleActionInput(form), requestId);
    return 'Society profile saved.';
  });
}

function committeeAction(
  message: string,
  operation: (input: unknown, requestId: string) => Promise<unknown>,
) {
  return async (form: FormData) =>
    runServerAction(ROUTE, async (requestId) => {
      await operation(readModuleActionInput(form), requestId);
      return message;
    });
}

export const saveCommitteeTermAction = committeeAction(
  'Committee term saved.',
  saveCommitteeTerm,
);
export const saveCommitteeAppointmentAction = committeeAction(
  'Committee appointment saved. Actual member roles are unchanged.',
  saveCommitteeAppointment,
);
export const openCommitteeTransferAction = committeeAction(
  'Committee handover opened.',
  openCommitteeTransfer,
);
export const saveCommitteeSectionAction = committeeAction(
  'Handover section saved.',
  saveCommitteeSection,
);
export const saveCommitteeInventoryItemAction = committeeAction(
  'Handover item saved.',
  saveCommitteeInventoryItem,
);
export const prepareCommitteeInventoryAction = committeeAction(
  'Handover inventory prepared.',
  prepareCommitteeInventory,
);
export const circulateCommitteeTransferAction = committeeAction(
  'Handover circulated to the named parties.',
  circulateCommitteeTransfer,
);
export const replyCommitteeTransferAction = committeeAction(
  'Handover reply recorded.',
  replyCommitteeTransfer,
);
export const openCommitteeGapAction = committeeAction(
  'Handover gap opened and assigned.',
  openCommitteeGap,
);
export const resolveCommitteeGapAction = committeeAction(
  'Handover gap resolution submitted.',
  resolveCommitteeGap,
);
export const reassignCommitteeGapAction = committeeAction(
  'Handover gap reassigned.',
  reassignCommitteeGap,
);
export const confirmCommitteeAccessAction = committeeAction(
  'Working admin access confirmed.',
  confirmCommitteeAccess,
);
export const completeCommitteeTransferAction = committeeAction(
  'Handover completed.',
  completeCommitteeTransfer,
);
export const issueCommitteeReceiptAction = committeeAction(
  'Dated handover receipt issued.',
  issueCommitteeReceipt,
);
export const saveCommitteeSettingAction = committeeAction(
  'Committee review setting submitted.',
  saveCommitteeSetting,
);
export async function previewCommitteeSettingAction(form: FormData) {
  return runServerAction(ROUTE, async (requestId) => {
    const data = await previewCommitteeSetting(
      readModuleActionInput(form),
      requestId,
    );
    return {
      message: 'Review setting impact previewed.',
      data,
    };
  });
}
export const decideCommitteeReviewAction = committeeAction(
  'Independent review decision saved.',
  decideCommitteeReview,
);
export const recordCommitteeCustodyAction = committeeAction(
  'Custody finding submitted.',
  recordCommitteeCustody,
);
export const prepareCommitteeReleaseAction = committeeAction(
  'Private handover release prepared.',
  prepareCommitteeRelease,
);
export const startCommitteeReleaseAction = committeeAction(
  'Handover release started.',
  startCommitteeRelease,
);
export const revokeCommitteeReleaseAction = committeeAction(
  'Handover release revoked.',
  revokeCommitteeRelease,
);
