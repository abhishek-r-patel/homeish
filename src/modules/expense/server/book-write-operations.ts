// Save P16 money entries, reversals, transfers and closed periods.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  FILE_CONTENT_TYPES,
  verifyFileAttachment,
} from '../../../core/files/attachments';
import { expenseContext } from './operation-context';
import {
  expenseDecisionInputSchema,
  expenseIncomeInputSchema,
  expenseMonthCloseInputSchema,
  expenseMonthReopenInputSchema,
  expenseRecordInputSchema,
  expenseReverseInputSchema,
} from '@/modules/expense/schemas/account-validation';
import { expenseRecordResultSchema } from '@/modules/expense/schemas/book-read-validation';
import {
  expenseTransferInputSchema,
  expenseTransferReverseInputSchema,
} from '@/modules/expense/schemas/fund-deposit-validation';
export async function recordExpense(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseRecordInputSchema, input);
  if (v.receiptPath)
    await verifyFileAttachment(context, {
      bucket: 'expense-files',
      contentTypes: FILE_CONTENT_TYPES,
      societyId,
      path: v.receiptPath,
      ownerPath: `${societyId}/${context.userId}/expense`,
    });
  return callModuleRpc(
    context,
    'expense_record',
    {
      p_society_id: societyId,
      p_account_id: v.accountId,
      p_category_id: v.categoryId,
      p_spent_on: v.spentOn,
      p_payee: v.payee,
      p_amount_paise: v.amountRupees,
      p_payment_mode: v.paymentMode,
      p_reference: v.reference,
      p_description: v.description,
      p_receipt_path: v.receiptPath,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    expenseRecordResultSchema,
    'Check the expense. Cash payments use the cash account, other modes use a bank account, and the date must be on or after the account opened, not in the future and not in a closed month.',
  );
}

export async function decideExpense(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('approve', requestId);
  const v = parseModuleInput(expenseDecisionInputSchema, input);
  return callModuleRpc(
    context,
    'expense_decide',
    {
      p_society_id: societyId,
      p_expense_id: v.expenseId,
      p_approve: v.approve,
      p_note: v.note,
      p_request_trace: requestId,
    },
    expenseRecordResultSchema,
    'This expense cannot be approved now. Its account may be inactive or its month closed.',
  );
}

export async function recordIncome(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseIncomeInputSchema, input);
  return callModuleRpc(
    context,
    'expense_income_record',
    {
      p_society_id: societyId,
      p_account_id: v.accountId,
      p_received_on: v.receivedOn,
      p_income_kind: v.incomeKind,
      p_payer: v.payer,
      p_amount_paise: v.amountRupees,
      p_reference: v.reference,
      p_description: v.description,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the income. The date must be on or after the account opened, not in the future and not in a closed month.',
  );
}

export async function reverseExpenseEntry(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseReverseInputSchema, input);
  return callModuleRpc(
    context,
    'expense_entry_reverse',
    {
      p_society_id: societyId,
      p_entry_id: v.entryId,
      p_reverse_on: v.reverseOn,
      p_reason: v.reason,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Only expenses and manual income can be reversed, on or after their date, in an open month.',
  );
}

export async function recordExpenseTransfer(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseTransferInputSchema, input);
  return callModuleRpc(
    context,
    'expense_transfer_record',
    {
      p_society_id: societyId,
      p_from_account_id: v.fromAccountId,
      p_to_account_id: v.toAccountId,
      p_transfer_on: v.transferOn,
      p_amount_paise: v.amountRupees,
      p_reference: v.reference,
      p_note: v.note,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose two active Accounts, an allowed date and a valid amount. Transfers move money between the society’s own accounts but never count as income or expense.',
  );
}

export async function reverseExpenseTransfer(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseTransferReverseInputSchema, input);
  return callModuleRpc(
    context,
    'expense_transfer_reverse',
    {
      p_society_id: societyId,
      p_transfer_pair_id: v.transferPairId,
      p_reverse_on: v.reverseOn,
      p_reason: v.reason,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Reverse both transfer legs together, on or after the transfer date and in open months.',
  );
}

export async function closeExpenseMonth(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseMonthCloseInputSchema, input);
  await callModuleRpc(
    context,
    'expense_month_close',
    { p_society_id: societyId, p_month: v.month, p_request_trace: requestId },
    z.null(),
    'Only finished months without expenses awaiting approval can be closed.',
  );
}

export async function reopenExpenseMonth(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseMonthReopenInputSchema, input);
  await callModuleRpc(
    context,
    'expense_month_reopen',
    {
      p_society_id: societyId,
      p_month: v.month,
      p_reason: v.reason,
      p_request_trace: requestId,
    },
    z.null(),
    'Give a reason to reopen the month.',
  );
}
