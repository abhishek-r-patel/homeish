// Keep billing setup mutations behind the standard server-action error boundary.
'use server';

import { revalidatePath } from 'next/cache';
import { runServerAction } from '@/core/actions/server-action';
import {
  addBillingFine,
  acknowledgeBillingInterest,
  cancelBillingPaymentPlan,
  confirmBillingPayment,
  confirmTenantMoveIn,
  estimateBilling,
  exportBillingReport,
  generateBillingBills,
  recordBillingPayment,
  previewBillingBills,
  saveBillingPaymentPlan,
  saveBillingRecoveryAction,
  saveBillingInterestRate,
  rejectBillingPayment,
  recordBillShare,
  saveBillingCharge,
  updateBillingSettings,
  updateBillingPaymentDetails,
  correctBillingPayment,
  previewBillingPaymentCorrection,
  clearBillingCheque,
  receiveBillingCheque,
  recordBillingChequeDeposit,
  requestBillingChequeReplacement,
  reviewBillingChequeReturn,
  markBillingChequeNotReceived,
  previewBillingChequeMissedCharges,
  confirmBillingChequeMissedCharge,
  requestBillingBillWaiver,
  reviewBillingBillWaiver,
  withdrawBillingBillWaiver,
  prepareBillingMaintenanceSchedule,
  communicateBillingMaintenanceSchedule,
  returnBillingMaintenanceToSetup,
} from '@/modules/billing/server/operations';

function value(formData: FormData, key: string): string {
  const input = formData.get(key);
  return typeof input === 'string' ? input : '';
}

function jsonValue(formData: FormData, key: string): unknown {
  try {
    return JSON.parse(value(formData, key));
  } catch {
    return null;
  }
}

export async function confirmBillingPaymentAction(formData: FormData) {
  return runServerAction('billing.payment.confirm', async (requestId) => {
    const result = await confirmBillingPayment(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return { data: result, message: 'Payment confirmed and receipt issued.' };
  });
}

export async function previewBillingPaymentCorrectionAction(
  formData: FormData,
) {
  return runServerAction('billing.payment.correction.preview', async () => ({
    data: await previewBillingPaymentCorrection(jsonValue(formData, 'input')),
  }));
}

export async function correctBillingPaymentAction(formData: FormData) {
  return runServerAction('billing.payment.correct', async (requestId) => {
    const result = await correctBillingPayment(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return { data: result, message: 'Linked payment correction recorded.' };
  });
}

function chequeInput(formData: FormData) {
  return jsonValue(formData, 'input');
}

export async function receiveBillingChequeAction(formData: FormData) {
  return runServerAction('billing.cheque.receive', async (requestId) => {
    const result = await receiveBillingCheque(chequeInput(formData), requestId);
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return { data: result, message: 'Physical cheque receipt recorded.' };
  });
}

export async function depositBillingChequeAction(formData: FormData) {
  return runServerAction('billing.cheque.deposit', async (requestId) => {
    const result = await recordBillingChequeDeposit(
      chequeInput(formData),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return { data: result, message: 'Cheque deposit attempt recorded.' };
  });
}

export async function clearBillingChequeAction(formData: FormData) {
  return runServerAction('billing.cheque.clear', async (requestId) => {
    const result = await clearBillingCheque(chequeInput(formData), requestId);
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return {
      data: result,
      message: 'Cheque bank credit confirmed and receipt issued.',
    };
  });
}

export async function reviewBillingChequeReturnAction(formData: FormData) {
  return runServerAction('billing.cheque.return.review', async (requestId) => {
    const result = await reviewBillingChequeReturn(
      chequeInput(formData),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return {
      data: result,
      message: 'Cheque bank outcome and responsibility saved.',
    };
  });
}

export async function requestBillingChequeReplacementAction(
  formData: FormData,
) {
  return runServerAction('billing.cheque.replacement', async (requestId) => {
    const result = await requestBillingChequeReplacement(
      chequeInput(formData),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return {
      data: result,
      message: 'Replacement deadline saved and notified.',
    };
  });
}

export async function markBillingChequeNotReceivedAction(formData: FormData) {
  return runServerAction('billing.cheque.not_received', async (requestId) => {
    const result = await markBillingChequeNotReceived(
      chequeInput(formData),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return { data: result, message: 'Cheque recorded as not received.' };
  });
}

export async function previewBillingChequeMissedChargesAction(
  formData: FormData,
) {
  return runServerAction('billing.cheque.charges.preview', async () => ({
    data: await previewBillingChequeMissedCharges(value(formData, 'chequeId')),
  }));
}

export async function confirmBillingChequeMissedChargeAction(
  formData: FormData,
) {
  return runServerAction(
    'billing.cheque.charges.confirm',
    async (requestId) => {
      const result = await confirmBillingChequeMissedCharge(
        jsonValue(formData, 'input'),
        requestId,
      );
      revalidatePath('/admin/billing');
      revalidatePath('/bills');
      return { data: result, message: 'Missed charge adjustment recorded.' };
    },
  );
}

export async function rejectBillingPaymentAction(formData: FormData) {
  return runServerAction('billing.payment.reject', async (requestId) => {
    const result = await rejectBillingPayment(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return { data: result, message: 'Payment rejected and resident notified.' };
  });
}

export async function recordBillingPaymentAction(formData: FormData) {
  return runServerAction('billing.payment.record', async (requestId) => {
    const result = await recordBillingPayment(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return { data: result, message: 'Payment recorded and receipt issued.' };
  });
}

export async function updateBillingSettingsAction(formData: FormData) {
  return runServerAction('billing.settings.update', async (requestId) => {
    const result = await updateBillingSettings(
      {
        dueDay: value(formData, 'dueDay'),
        rounding: value(formData, 'rounding'),
        billEmailOnPublish: formData.get('billEmailOnPublish') === 'true',
        correctionCommitteeAlert:
          formData.get('correctionCommitteeAlert') === 'true',
        waiverCommitteeApproval:
          formData.get('waiverCommitteeApproval') === 'true',
        expectedUpdatedAt: value(formData, 'expectedUpdatedAt'),
      },
      requestId,
    );
    revalidatePath('/admin/billing');
    return { data: result, message: 'Society billing preferences saved.' };
  });
}

export async function recordBillShareAction(formData: FormData) {
  return runServerAction('billing.bill.share', async (requestId) => {
    const result = await recordBillShare(
      {
        billId: value(formData, 'billId'),
        channel: value(formData, 'channel'),
      },
      requestId,
    );
    return { data: result, message: 'Share started.' };
  });
}

export async function acknowledgeBillingInterestAction() {
  return runServerAction('billing.interest.acknowledge', async (requestId) => {
    const result = await acknowledgeBillingInterest(requestId);
    revalidatePath('/admin/billing');
    return { data: result, message: 'Interest warning acknowledged.' };
  });
}

export async function saveBillingInterestRateAction(formData: FormData) {
  return runServerAction('billing.interest.save', async (requestId) => {
    const result = await saveBillingInterestRate(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    return {
      data: result,
      message: 'Interest mode and rate history saved.',
    };
  });
}

export async function previewBillingBillsAction(formData: FormData) {
  return runServerAction('billing.bills.preview', async () => {
    const result = await previewBillingBills(jsonValue(formData, 'input'));
    return { data: result };
  });
}

export async function generateBillingBillsAction(formData: FormData) {
  return runServerAction('billing.bills.generate', async (requestId) => {
    const result = await generateBillingBills(
      jsonValue(formData, 'input'),
      value(formData, 'previewHash'),
      requestId,
    );
    revalidatePath('/admin/billing');
    return {
      data: result,
      message:
        result.generated_bill_count === 0
          ? 'No new bills were generated. The selected charges are already on bills for this period.'
          : `${result.generated_bill_count} bill${result.generated_bill_count === 1 ? '' : 's'} generated.`,
    };
  });
}

export async function prepareBillingMaintenanceScheduleAction(
  formData: FormData,
) {
  return runServerAction('billing.maintenance.prepare', async (requestId) => {
    const result = await prepareBillingMaintenanceSchedule(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/admin/expenses/budget');
    return {
      data: result,
      message:
        'Future maintenance rates prepared. No bill or communication was created.',
    };
  });
}

export async function communicateBillingMaintenanceScheduleAction(
  formData: FormData,
) {
  return runServerAction(
    'billing.maintenance.communicate',
    async (requestId) => {
      const result = await communicateBillingMaintenanceSchedule(
        jsonValue(formData, 'input'),
        requestId,
      );
      revalidatePath('/admin/billing');
      revalidatePath('/bills');
      return {
        data: result,
        message: 'Full household communication coverage recorded.',
      };
    },
  );
}

export async function returnBillingMaintenanceToSetupAction(
  formData: FormData,
) {
  return runServerAction('billing.maintenance.return', async (requestId) => {
    const result = await returnBillingMaintenanceToSetup(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return {
      data: result,
      message:
        'The current normal rate is restored after explicit confirmation.',
    };
  });
}

export async function saveBillingChargeAction(formData: FormData) {
  return runServerAction('billing.charges.save', async (requestId) => {
    const charge = await saveBillingCharge(
      {
        id: value(formData, 'id') || null,
        name: value(formData, 'name'),
        method: value(formData, 'method'),
        amountRupees: value(formData, 'amountRupees'),
        eligibility: value(formData, 'eligibility') || 'all',
        percentRate: value(formData, 'percentRate'),
        baseChargeTypeId: value(formData, 'baseChargeTypeId') || null,
        active: value(formData, 'active') === 'true',
        expectedUpdatedAt: value(formData, 'expectedUpdatedAt') || null,
      },
      requestId,
    );
    revalidatePath('/admin/billing');
    return { data: charge, message: 'Charge type saved.' };
  });
}

export async function updateBillingPaymentDetailsAction(formData: FormData) {
  return runServerAction('billing.paymentDetails.update', async (requestId) => {
    const result = await updateBillingPaymentDetails(
      {
        upiId: value(formData, 'upiId'),
        payeeName: value(formData, 'payeeName'),
        qrPath: value(formData, 'qrPath') || null,
        expectedUpdatedAt: value(formData, 'expectedUpdatedAt') || null,
      },
      requestId,
    );
    revalidatePath('/admin/billing');
    return { data: result.details, message: result.message };
  });
}

export async function estimateBillingAction(formData: FormData) {
  return runServerAction('billing.estimate', async (requestId) => ({
    data: await estimateBilling(jsonValue(formData, 'input'), requestId),
  }));
}

export async function confirmTenantMoveInAction(formData: FormData) {
  return runServerAction(
    'billing.occupancy.confirmMoveIn',
    async (requestId) => {
      await confirmTenantMoveIn(
        {
          occupantId: value(formData, 'occupantId'),
          moveInOn: value(formData, 'moveInOn'),
        },
        requestId,
      );
      return 'Actual move-in date confirmed for billing.';
    },
  );
}

export async function addBillingFineAction(formData: FormData) {
  return runServerAction('billing.fine.add', async (requestId) => {
    const result = await addBillingFine(
      {
        unitId: value(formData, 'unitId'),
        amountRupees: value(formData, 'amountRupees'),
        reason: value(formData, 'reason'),
        fineDate: value(formData, 'fineDate'),
      },
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return { data: result, message: 'Fine added and residents notified.' };
  });
}

export async function waiveBillingBillAction(formData: FormData) {
  return runServerAction('billing.bill.waive', async (requestId) => {
    const cancel = value(formData, 'cancel') === 'true';
    const result = await requestBillingBillWaiver(
      {
        billId: value(formData, 'billId'),
        amountRupees: value(formData, 'amountRupees'),
        reason: value(formData, 'reason'),
        cancel,
        expectedOutstandingPaise: Number(
          value(formData, 'expectedOutstandingPaise'),
        ),
        clientRequestId: value(formData, 'clientRequestId'),
      },
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return {
      data: result,
      message: cancel ? 'Bill cancelled.' : 'Waiver applied.',
    };
  });
}

export async function reviewBillingWaiverAction(formData: FormData) {
  return runServerAction('billing.waiver.review', async (requestId) => {
    const result = await reviewBillingBillWaiver(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return { data: result, message: 'Waiver review saved.' };
  });
}

export async function withdrawBillingWaiverAction(formData: FormData) {
  return runServerAction('billing.waiver.withdraw', async (requestId) => {
    const result = await withdrawBillingBillWaiver(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    revalidatePath('/bills');
    return { data: result, message: 'Waiver request withdrawn.' };
  });
}

export async function saveBillingPaymentPlanAction(formData: FormData) {
  return runServerAction('billing.paymentPlan.save', async (requestId) => {
    const result = await saveBillingPaymentPlan(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    return {
      data: result,
      message: value(formData, 'id')
        ? 'Payment plan updated.'
        : 'Payment plan created.',
    };
  });
}

export async function cancelBillingPaymentPlanAction(formData: FormData) {
  return runServerAction('billing.paymentPlan.cancel', async (requestId) => {
    const result = await cancelBillingPaymentPlan(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    return { data: result, message: 'Payment plan cancelled and retained.' };
  });
}

export async function saveBillingRecoveryActionAction(formData: FormData) {
  return runServerAction('billing.recoveryAction.save', async (requestId) => {
    const result = await saveBillingRecoveryAction(
      jsonValue(formData, 'input'),
      requestId,
    );
    revalidatePath('/admin/billing');
    return {
      data: result,
      message: value(formData, 'id')
        ? 'Recovery action updated.'
        : 'Recovery action saved.',
    };
  });
}

export async function exportBillingReportAction(formData: FormData) {
  return runServerAction('billing.reports.export', async (requestId) => {
    const result = await exportBillingReport(
      {
        report: value(formData, 'report'),
        from: value(formData, 'from'),
        to: value(formData, 'to'),
      },
      requestId,
    );
    return {
      data: result,
      message: `Export ready with ${result.row_count} row${result.row_count === 1 ? '' : 's'}.`,
    };
  });
}
