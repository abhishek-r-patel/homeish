// Validate vendor contracts, staff checks, work orders and bill input.
import { z } from 'zod';
import { optionalText, paise, requiredText, version } from './common';
import {
  amountOrZero,
  checkContractPeriod,
  contractTerms,
  dateOnly,
  optionalDate,
} from './register-common';

export const vendorAttendanceBasisInputSchema = z
  .object({
    contractId: z.uuid(),
    basis: z.enum(['worker_day', 'attended_shift']),
  })
  .strict();

export const vendorContractInputSchema = z
  .object({
    contractId: z.uuid().nullable(),
    vendorId: z.uuid('Choose a vendor.').nullable(),
    ...contractTerms,
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid().nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    checkContractPeriod(value, context);
    if ((value.contractId === null) !== (value.expectedVersion === null)) {
      context.addIssue({
        code: 'custom',
        path: ['expectedVersion'],
        message: 'Refresh the contract before saving.',
      });
    }
    if (value.contractId === null && value.vendorId === null) {
      context.addIssue({
        code: 'custom',
        path: ['vendorId'],
        message: 'Choose a vendor.',
      });
    }
    if (value.contractId === null && value.clientRequestId === null) {
      context.addIssue({
        code: 'custom',
        path: ['clientRequestId'],
        message: 'Refresh the page and retry.',
      });
    }
  });

export const vendorContractRenewInputSchema = z
  .object({
    predecessorId: z.uuid(),
    ...contractTerms,
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine(checkContractPeriod);

export const vendorContractTerminateInputSchema = z
  .object({
    contractId: z.uuid(),
    terminatedOn: dateOnly,
    reason: requiredText(500, 'Enter a reason for ending the contract early.'),
    expectedVersion: version,
  })
  .strict();

export const vendorStaffDayCheckInputSchema = z
  .object({
    checkId: z.uuid().nullable(),
    contractId: z.uuid('Choose a contract.'),
    month: dateOnly,
    sanctionedDays: z
      .number()
      .int()
      .min(1, 'Use 1 to 31 sanctioned days.')
      .max(31, 'Use 1 to 31 sanctioned days.')
      .nullable(),
    actualDays: z
      .number()
      .int('Use 0 to 31 actual days.')
      .min(0, 'Use 0 to 31 actual days.')
      .max(31, 'Use 0 to 31 actual days.'),
    contractedAmountPaise: amountOrZero,
    ratePaise: paise.nullable(),
    manualDeductionPaise: paise.nullable(),
    manualDeductionReason: optionalText(500),
    billRaisedPaise: amountOrZero.nullable(),
    editReason: optionalText(500),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid().nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.ratePaise !== null && value.manualDeductionPaise !== null) {
      context.addIssue({
        code: 'custom',
        path: ['manualDeductionPaise'],
        message: 'Use either a per-day rate or a manual deduction.',
      });
    }
    if (
      value.manualDeductionPaise !== null &&
      value.manualDeductionReason === null
    ) {
      context.addIssue({
        code: 'custom',
        path: ['manualDeductionReason'],
        message: 'Enter a reason for the manual deduction.',
      });
    }
    if (
      value.manualDeductionPaise === null &&
      value.manualDeductionReason !== null
    ) {
      context.addIssue({
        code: 'custom',
        path: ['manualDeductionPaise'],
        message: 'Enter the manual deduction amount for this reason.',
      });
    }
    if (value.checkId === null) {
      if (value.clientRequestId === null || value.expectedVersion !== null) {
        context.addIssue({
          code: 'custom',
          path: ['clientRequestId'],
          message: 'Refresh the page and retry.',
        });
      }
    } else {
      if (value.expectedVersion === null) {
        context.addIssue({
          code: 'custom',
          path: ['expectedVersion'],
          message: 'Refresh the check before saving.',
        });
      }
      if (value.editReason === null) {
        context.addIssue({
          code: 'custom',
          path: ['editReason'],
          message: 'Enter a reason for editing this check.',
        });
      }
    }
  });

export const vendorWorkOrderCreateInputSchema = z
  .object({
    purchaseRequestId: z.uuid('Choose an approved purchase request.'),
    description: optionalText(2000),
    valuePaise: paise.nullable(),
    issuedOn: optionalDate,
    dueOn: optionalDate,
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.issuedOn && value.dueOn && value.dueOn < value.issuedOn) {
      context.addIssue({
        code: 'custom',
        path: ['dueOn'],
        message: 'The due date must be on or after the issue date.',
      });
    }
  });

export const vendorWorkOrderUpdateInputSchema = z
  .object({
    workOrderId: z.uuid(),
    description: requiredText(2000, 'Describe the work.'),
    dueOn: optionalDate,
    expectedVersion: version,
  })
  .strict();

export const vendorWorkOrderStatusInputSchema = z
  .object({
    workOrderId: z.uuid(),
    status: z.enum(['in_progress', 'completed', 'cancelled']),
    completedOn: optionalDate,
    reason: optionalText(500),
    expectedVersion: version,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status === 'completed' && value.completedOn === null) {
      context.addIssue({
        code: 'custom',
        path: ['completedOn'],
        message: 'Enter the completion date.',
      });
    }
    if (value.status === 'cancelled' && value.reason === null) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Enter a reason for cancelling.',
      });
    }
  });

export const vendorBillInputSchema = z
  .object({
    billId: z.uuid().nullable(),
    vendorId: z.uuid('Choose a vendor.'),
    invoiceNumber: requiredText(60, 'Enter the invoice number.'),
    invoiceDate: dateOnly,
    amountPaise: paise,
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid().nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.billId === null) !== (value.expectedVersion === null)) {
      context.addIssue({
        code: 'custom',
        path: ['expectedVersion'],
        message: 'Refresh the bill before saving.',
      });
    }
    if (value.billId === null && value.clientRequestId === null) {
      context.addIssue({
        code: 'custom',
        path: ['clientRequestId'],
        message: 'Refresh the page and retry.',
      });
    }
  });

export const vendorBillCancelInputSchema = z
  .object({
    billId: z.uuid(),
    reason: requiredText(500, 'Enter a reason for cancelling the bill.'),
    expectedVersion: version,
  })
  .strict();

export const vendorBillPaymentLinkInputSchema = z
  .object({
    billId: z.uuid(),
    entryId: z.uuid('Choose a cash-book entry.'),
    amountPaise: paise,
    clientRequestId: z.uuid(),
  })
  .strict();

export const vendorBillPaymentUnlinkInputSchema = z
  .object({
    paymentId: z.uuid(),
    reason: requiredText(500, 'Enter a reason for unlinking.'),
  })
  .strict();
