// Read and save P40 deposit, interest, transfer, corpus and work records.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { expenseContext } from './operation-context';
import {
  expenseFixedDepositInputSchema,
  expenseFixedDepositsSchema,
  expenseFundInterestInputSchema,
  expenseFundInterestRecordsSchema,
} from '@/modules/expense/schemas/fund-deposit-validation';
import {
  expenseFundCorpusInputSchema,
  expenseFundCorpusSchema,
  expenseFundReceiptLinkInputSchema,
  expenseFundTransferInputSchema,
  expenseFundTransferReverseInputSchema,
  expenseFundTransferRuleInputSchema,
  expenseFundTransfersSchema,
} from '@/modules/expense/schemas/fund-transfer-validation';
import {
  expenseFundWorkInputSchema,
  expenseFundWorkLinkInputSchema,
  expenseFundWorksSchema,
} from '@/modules/expense/schemas/fund-work-validation';
export async function getExpenseFixedDeposits() {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_fixed_deposits_list',
    { p_society_id: societyId },
    expenseFixedDepositsSchema,
    'Could not load fixed deposits.',
  );
}

export async function saveExpenseFixedDeposit(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFixedDepositInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fixed_deposit_save',
    {
      p_society_id: societyId,
      p_deposit_id: v.depositId,
      p_predecessor_id: v.predecessorId,
      p_fund_id: v.fundId,
      p_account_id: v.accountId,
      p_bank_name: v.bankName,
      p_reference: v.reference,
      p_principal_paise: v.principalRupees,
      p_quoted_rate: v.quotedRate,
      p_deposit_on: v.depositOn,
      p_maturity_on: v.maturityOn,
      p_maturity_value_paise: v.maturityValueRupees,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the fund, deposit account and bank-confirmed deposit terms. A renewal keeps the same account and fund.',
  );
}

export async function getExpenseFundInterestRecords() {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_fund_interest_list',
    { p_society_id: societyId },
    expenseFundInterestRecordsSchema,
    'Could not load interest and TDS records.',
  );
}

export async function saveExpenseFundInterest(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundInterestInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_interest_save',
    {
      p_society_id: societyId,
      p_record_id: v.recordId,
      p_fund_id: v.fundId,
      p_fixed_deposit_id: v.fixedDepositId,
      p_income_entry_id: v.incomeEntryId,
      p_source_label: v.sourceLabel,
      p_period_from: v.periodFrom,
      p_period_to: v.periodTo,
      p_gross_interest_paise: v.grossInterestRupees,
      p_tax_withheld_paise: v.taxWithheldRupees,
      p_actual_credit_paise: v.actualCreditRupees,
      p_average_balance_paise: v.averageBalanceRupees,
      p_note: v.note,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the fund, dates, source, bank amounts and linked Accounts interest income.',
  );
}

export async function getExpenseFundTransfers() {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_fund_transfers_list',
    { p_society_id: societyId },
    expenseFundTransfersSchema,
    'Could not load fund transfer rules and records.',
  );
}

export async function saveExpenseFundTransferRule(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundTransferRuleInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_transfer_rule_save',
    {
      p_society_id: societyId,
      p_rule_id: v.ruleId,
      p_from_fund_id: v.fromFundId,
      p_to_fund_id: v.toFundId,
      p_active: v.active,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose two active funds. Existing transfer pairs cannot be changed; deactivate the rule instead.',
  );
}

export async function recordExpenseFundTransfer(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundTransferInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_transfer_record',
    {
      p_society_id: societyId,
      p_from_fund_id: v.fromFundId,
      p_to_fund_id: v.toFundId,
      p_transfer_on: v.transferOn,
      p_amount_paise: v.amountRupees,
      p_reason: v.reason,
      p_decision_reference: v.decisionReference,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose a configured fund pair and an available source-fund balance. This moves allocation only, not bank money.',
  );
}

export async function reverseExpenseFundTransfer(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundTransferReverseInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_transfer_reverse',
    {
      p_society_id: societyId,
      p_transfer_id: v.transferId,
      p_reverse_on: v.reverseOn,
      p_reason: v.reason,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Give a reason and reverse the allocation transfer on or after its original date.',
  );
}

export async function getExpenseFundCorpus() {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_fund_corpus_list',
    { p_society_id: societyId },
    expenseFundCorpusSchema,
    'Could not load corpus records.',
  );
}

export async function saveExpenseFundCorpus(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundCorpusInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_corpus_save',
    {
      p_society_id: societyId,
      p_record_id: v.recordId,
      p_unit_id: v.unitId,
      p_fund_id: v.fundId,
      p_event_description: v.eventDescription,
      p_event_on: v.eventOn,
      p_reported_amount_paise: v.reportedAmountRupees,
      p_concession_paise: v.concessionRupees,
      p_concession_reason: v.concessionReason,
      p_decision_reference: v.decisionReference,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the unit, fund, reported amount, concession and decision reference.',
  );
}

export async function linkExpenseFundReceipt(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundReceiptLinkInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_receipt_link',
    {
      p_society_id: societyId,
      p_corpus_record_id: v.corpusRecordId,
      p_entry_id: v.entryId,
      p_amount_paise: v.amountRupees,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose an unreversed Accounts receipt allocated to this fund and stay within both source and corpus caps.',
  );
}

export async function getExpenseFundWorks() {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_fund_works_list',
    { p_society_id: societyId },
    expenseFundWorksSchema,
    'Could not load sanctioned work.',
  );
}

export async function saveExpenseFundWork(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundWorkInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_work_save',
    {
      p_society_id: societyId,
      p_work_id: v.workId,
      p_fund_id: v.fundId,
      p_title: v.title,
      p_sanctioned_amount_paise: v.sanctionedAmountRupees,
      p_sanctioned_on: v.sanctionedOn,
      p_valid_until: v.validUntil,
      p_meeting_resolution_id: v.meetingResolutionId,
      p_external_reference: v.externalReference,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose a passed Homeish resolution or an external reference, plus a fund and valid sanction details.',
  );
}

export async function linkExpenseFundWork(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundWorkLinkInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_work_link',
    {
      p_society_id: societyId,
      p_work_id: v.workId,
      p_entry_id: v.entryId,
      p_amount_paise: v.amountRupees,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose an unreversed posted expense in this fund and stay within its unlinked allocation and sanctioned amount.',
  );
}
