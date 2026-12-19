// Run tenancy mutations through current-role operations and the shared action envelope.
'use server';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import {
  attachTenancyDocument,
  completeTenancyMove,
  consentTenancyMove,
  createTenancyMove,
  decideTenancyMove,
  issueTenancyNoc,
  saveTenancyAgreementMetadata,
  saveTenancySettings,
  saveTenancyVerification,
} from '@/modules/tenancy/server/moves/operations';
import {
  acknowledgeClearanceWarning,
  advanceTransferCase,
  checkClearanceDues,
  recordTransferDecision,
  saveTransferCase,
} from '@/modules/tenancy/server/transfers/case-operations';
import {
  approveClearanceHandover,
  attachClearanceFile,
  consentClearanceHandover,
  draftClearanceHandover,
} from '@/modules/tenancy/server/transfers/clearance-operations';
import {
  issueTenancyCertificate,
  supersedeTenancyCertificate,
} from '@/modules/tenancy/server/transfers/certificate-operations';
import { acknowledgeUnitHandover } from '@/modules/structure/server/handover-operations';
import {
  acknowledgeTransitionItem,
  assignTransitionFollowup,
  resolveTransitionFollowup,
} from '@/modules/tenancy/server/moves/transition-operations';
import {
  confirmTenancyRenewal,
  decideTenancyRenewal,
  proposeTenancyRenewal,
} from '@/modules/tenancy/server/moves/renewal-operations';
import {
  finishTransferTransition,
  recordTransferOwnershipReport,
} from '@/modules/tenancy/server/transfers/ownership-comparison';
import {
  decideTenancyApplication,
  decideTenancyApplicationReview,
  issueTenancyApplicationCertificate,
  requestTenancyApplicationReview,
  revokeTenancyApplicationCertificate,
  saveTenancyApplicationRule,
  submitTenancyApplication,
  withdrawTenancyApplication,
} from '@/modules/tenancy/server/transfers/application-operations';
import {
  changeTenancyPermit,
  confirmTenancyPermitTerms,
  decideTenancyPermit,
  prepareTenancyPermitPasses,
  proposeTenancyPermit,
} from '@/modules/tenancy/server/transfers/permit-operations';
import {
  closeTenancyPermit,
  raiseTenancyPermitDispute,
  recordTenancyPermitDeposit,
  recordTenancyPermitInspection,
  resolveTenancyPermitDispute,
} from '@/modules/tenancy/server/transfers/permit-outcomes';

export async function createTenancyAction(form: FormData) {
  return runServerAction<string>('/tenancy', async (requestId) => ({
    data: await createTenancyMove(readModuleActionInput(form), requestId),
    message: 'Move request created. Attach the required proofs next.',
  }));
}

export async function attachTenancyProofAction(form: FormData) {
  return runServerAction('/tenancy', async (requestId) => {
    await attachTenancyDocument(readModuleActionInput(form), requestId);
    return 'Private proof attached to the request.';
  });
}

export async function consentTenancyAction(form: FormData) {
  return runServerAction('/tenancy', async (requestId) => {
    await consentTenancyMove(readModuleActionInput(form), requestId);
    return 'Owner consent recorded. An administrator must review the schedule.';
  });
}

export async function decideTenancyAction(form: FormData) {
  return runServerAction('/tenancy', async (requestId) => {
    await decideTenancyMove(readModuleActionInput(form), requestId);
    return 'Move decision saved.';
  });
}

export async function completeTenancyAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await completeTenancyMove(readModuleActionInput(form), requestId);
    return 'Actual move completed and household access updated.';
  });
}

export async function issueTenancyNocAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await issueTenancyNoc(readModuleActionInput(form), requestId);
    return 'Move-out NOC issued. Open it from the private documents.';
  });
}

export async function saveTenancySettingsAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await saveTenancySettings(readModuleActionInput(form), requestId);
    return 'Tenant proof requirement saved.';
  });
}

export async function saveTenancyVerificationAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await saveTenancyVerification(readModuleActionInput(form), requestId);
    return 'Verification tracking saved.';
  });
}

export async function saveTenancyAgreementMetadataAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await saveTenancyAgreementMetadata(readModuleActionInput(form), requestId);
    return 'Agreement metadata saved.';
  });
}

export async function acknowledgeClearanceWarningAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await acknowledgeClearanceWarning(readModuleActionInput(form), requestId);
    return 'Clearance warning acknowledged for this society.';
  });
}

export async function acknowledgeUnitHandoverAction(form: FormData) {
  return runServerAction('/tenancy', async (requestId) => {
    await acknowledgeUnitHandover(readModuleActionInput(form), requestId);
    return 'Unit handover acknowledged.';
  });
}

export async function saveTransferCaseAction(form: FormData) {
  return runServerAction<string>(
    '/admin/tenancy/transfers',
    async (requestId) => ({
      data: await saveTransferCase(readModuleActionInput(form), requestId),
      message: 'Transfer case saved. No Core ownership changed.',
    }),
  );
}

export async function advanceTransferCaseAction(form: FormData) {
  return runServerAction('/admin/tenancy/transfers', async (requestId) => {
    await advanceTransferCase(readModuleActionInput(form), requestId);
    return 'Transfer stage saved.';
  });
}

export async function recordTransferDecisionAction(form: FormData) {
  return runServerAction('/admin/tenancy/transfers', async (requestId) => {
    await recordTransferDecision(readModuleActionInput(form), requestId);
    return 'Committee decision saved.';
  });
}

export async function draftClearanceHandoverAction(form: FormData) {
  return runServerAction<string>(
    '/admin/tenancy/transfers',
    async (requestId) => ({
      data: await draftClearanceHandover(
        readModuleActionInput(form),
        requestId,
      ),
      message: 'Conditional handover drafted from the current dues check.',
    }),
  );
}

export async function approveClearanceHandoverAction(form: FormData) {
  return runServerAction('/admin/tenancy/transfers', async (requestId) => {
    await approveClearanceHandover(readModuleActionInput(form), requestId);
    return 'Conditional handover approved. Unit dues are unchanged.';
  });
}

export async function checkClearanceDuesAction(form: FormData) {
  return runServerAction('/admin/tenancy/transfers', async () => {
    const data = await checkClearanceDues(readModuleActionInput(form));
    return { data };
  });
}

export async function consentClearanceHandoverAction(form: FormData) {
  return runServerAction('/tenancy', async (requestId) => {
    await consentClearanceHandover(readModuleActionInput(form), requestId);
    return 'Handover consent recorded for this exact version.';
  });
}

export async function attachClearanceFileAction(form: FormData) {
  return runServerAction('/admin/tenancy/transfers', async (requestId) => {
    await attachClearanceFile(readModuleActionInput(form), requestId);
    return 'Private signed agreement attached to the draft handover.';
  });
}

export async function issueTenancyCertificateAction(form: FormData) {
  return runServerAction<string>(
    '/admin/tenancy/transfers',
    async (requestId) => ({
      data: await issueTenancyCertificate(
        readModuleActionInput(form),
        requestId,
      ),
      message: 'Numbered tenancy certificate issued.',
    }),
  );
}

export async function supersedeTenancyCertificateAction(form: FormData) {
  return runServerAction('/admin/tenancy/transfers', async (requestId) => {
    await supersedeTenancyCertificate(readModuleActionInput(form), requestId);
    return 'Certificate superseded. The original PDF remains unchanged.';
  });
}

export async function assignTransitionFollowupAction(form: FormData) {
  return runServerAction<string>('/admin/tenancy', async (requestId) => ({
    data: await assignTransitionFollowup(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Follow-up assigned. The source item remains unchanged.',
  }));
}

export async function resolveTransitionFollowupAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await resolveTransitionFollowup(readModuleActionInput(form), requestId);
    return 'Follow-up outcome saved.';
  });
}

export async function acknowledgeTransitionItemAction(form: FormData) {
  return runServerAction('/tenancy', async (requestId) => {
    await acknowledgeTransitionItem(readModuleActionInput(form), requestId);
    return 'The selected handover item acknowledgement was recorded.';
  });
}

export async function recordTransferOwnershipReportAction(form: FormData) {
  return runServerAction('/admin/tenancy/transfers', async (requestId) => {
    await recordTransferOwnershipReport(readModuleActionInput(form), requestId);
    return 'Record-only ownership report saved. Core ownership is unchanged.';
  });
}

export async function finishTransferTransitionAction(form: FormData) {
  return runServerAction('/admin/tenancy/transfers', async (requestId) => {
    await finishTransferTransition(readModuleActionInput(form), requestId);
    return 'Internal checklist finished. No Core ownership was changed.';
  });
}

export async function proposeTenancyRenewalAction(form: FormData) {
  return runServerAction<string>('/tenancy', async (requestId) => ({
    data: await proposeTenancyRenewal(readModuleActionInput(form), requestId),
    message: 'Renewal proposed. The tenant and a current owner must confirm.',
  }));
}

export async function confirmTenancyRenewalAction(form: FormData) {
  return runServerAction('/tenancy', async (requestId) => {
    await confirmTenancyRenewal(readModuleActionInput(form), requestId);
    return 'Renewal confirmation recorded for this exact version.';
  });
}

export async function decideTenancyRenewalAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await decideTenancyRenewal(readModuleActionInput(form), requestId);
    return 'Renewal decision saved. Occupancy and access remain unchanged.';
  });
}

export async function saveTenancyApplicationRuleAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await saveTenancyApplicationRule(readModuleActionInput(form), requestId);
    return 'Certificate application rule saved.';
  });
}

export async function submitTenancyApplicationAction(form: FormData) {
  return runServerAction<string>('/tenancy', async (requestId) => ({
    data: await submitTenancyApplication(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Private certificate application submitted for review.',
  }));
}

export async function decideTenancyApplicationAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await decideTenancyApplication(readModuleActionInput(form), requestId);
    return 'Application decision saved.';
  });
}

export async function requestTenancyApplicationReviewAction(form: FormData) {
  return runServerAction('/tenancy', async (requestId) => {
    await requestTenancyApplicationReview(
      readModuleActionInput(form),
      requestId,
    );
    return 'One refusal review requested.';
  });
}

export async function decideTenancyApplicationReviewAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await decideTenancyApplicationReview(
      readModuleActionInput(form),
      requestId,
    );
    return 'Refusal review outcome saved.';
  });
}

export async function withdrawTenancyApplicationAction(form: FormData) {
  return runServerAction('/tenancy', async (requestId) => {
    await withdrawTenancyApplication(readModuleActionInput(form), requestId);
    return 'Application withdrawn.';
  });
}

export async function issueTenancyApplicationCertificateAction(form: FormData) {
  return runServerAction<string>('/admin/tenancy', async (requestId) => ({
    data: await issueTenancyApplicationCertificate(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Numbered private certificate issued.',
  }));
}

export async function revokeTenancyApplicationCertificateAction(
  form: FormData,
) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await revokeTenancyApplicationCertificate(
      readModuleActionInput(form),
      requestId,
    );
    return 'Certificate revoked. The immutable PDF remains in history.';
  });
}

export async function proposeTenancyPermitAction(form: FormData) {
  return runServerAction<string>('/tenancy', async (requestId) => ({
    data: await proposeTenancyPermit(readModuleActionInput(form), requestId),
    message:
      'Renovation permit proposed. No work or gate access is allowed yet.',
  }));
}

export async function confirmTenancyPermitTermsAction(form: FormData) {
  return runServerAction('/tenancy', async (requestId) => {
    await confirmTenancyPermitTerms(readModuleActionInput(form), requestId);
    return 'Exact permit terms confirmed.';
  });
}

export async function decideTenancyPermitAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await decideTenancyPermit(readModuleActionInput(form), requestId);
    return 'Permit decision saved. A permit still does not create admission.';
  });
}

export async function changeTenancyPermitAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await changeTenancyPermit(readModuleActionInput(form), requestId);
    return 'Permit change saved. Unused passes were invalidated where required.';
  });
}

export async function prepareTenancyPermitPassesAction(form: FormData) {
  return runServerAction('/visitors', async (requestId) => ({
    data: await prepareTenancyPermitPasses(
      readModuleActionInput(form),
      requestId,
    ),
    message:
      'Worker passes prepared. Each pass is checked again at the gate and remains subject to checkout.',
  }));
}

export async function recordTenancyPermitInspectionAction(form: FormData) {
  return runServerAction('/housekeeping/rounds', async (requestId) => {
    await recordTenancyPermitInspection(readModuleActionInput(form), requestId);
    return 'Renovation inspection recorded.';
  });
}

export async function raiseTenancyPermitDisputeAction(form: FormData) {
  return runServerAction('/tenancy', async (requestId) => {
    await raiseTenancyPermitDispute(readModuleActionInput(form), requestId);
    return 'Permit dispute raised for private review.';
  });
}

export async function resolveTenancyPermitDisputeAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await resolveTenancyPermitDispute(readModuleActionInput(form), requestId);
    return 'Permit dispute resolved.';
  });
}

export async function closeTenancyPermitAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await closeTenancyPermit(readModuleActionInput(form), requestId);
    return 'Work closed. External deposit state remains separate.';
  });
}

export async function recordTenancyPermitDepositAction(form: FormData) {
  return runServerAction('/admin/tenancy', async (requestId) => {
    await recordTenancyPermitDeposit(readModuleActionInput(form), requestId);
    return 'External deposit evidence recorded. No money was moved.';
  });
}
