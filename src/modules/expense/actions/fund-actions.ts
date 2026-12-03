// Run P40 fund, deposit, transfer, corpus and sanctioned-work actions.
'use server';
import { runServerAction } from '@/core/actions/server-action';
import { parseExpenseActionInput as input } from './action-input';
import {
  linkExpenseFundReceipt,
  linkExpenseFundWork,
  recordExpenseFundTransfer,
  reverseExpenseFundTransfer,
  saveExpenseFixedDeposit,
  saveExpenseFundCorpus,
  saveExpenseFundInterest,
  saveExpenseFundTransferRule,
  saveExpenseFundWork,
} from '@/modules/expense/server/fund-ledger-operations';
import {
  saveExpenseFundTarget,
  saveExpenseStatementBalance,
} from '@/modules/expense/server/fund-report-operations';
import {
  activateExpenseFunds,
  confirmExpenseFundAllocations,
  correctExpenseFundAllocation,
  correctExpenseFundOpening,
  saveExpenseFund,
  saveExpenseFundMapping,
} from '@/modules/expense/server/fund-setup-operations';

export async function saveExpenseFixedDepositAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await saveExpenseFixedDeposit(input(form), id);
    return 'Fixed deposit saved.';
  });
}
export async function saveExpenseFundInterestAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await saveExpenseFundInterest(input(form), id);
    return 'Interest and TDS record saved.';
  });
}
export async function saveExpenseFundTransferRuleAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await saveExpenseFundTransferRule(input(form), id);
    return 'Fund transfer pair saved.';
  });
}
export async function recordExpenseFundTransferAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await recordExpenseFundTransfer(input(form), id);
    return 'Fund allocation transfer recorded.';
  });
}
export async function reverseExpenseFundTransferAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await reverseExpenseFundTransfer(input(form), id);
    return 'Fund allocation transfer reversed.';
  });
}
export async function saveExpenseFundCorpusAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await saveExpenseFundCorpus(input(form), id);
    return 'Corpus record saved. This is not a bill or legal debt.';
  });
}
export async function linkExpenseFundReceiptAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await linkExpenseFundReceipt(input(form), id);
    return 'Receipt linked to the corpus record.';
  });
}
export async function saveExpenseFundWorkAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await saveExpenseFundWork(input(form), id);
    return 'Sanctioned work saved.';
  });
}
export async function linkExpenseFundWorkAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await linkExpenseFundWork(input(form), id);
    return 'Accounts expense linked to sanctioned work.';
  });
}
export async function saveExpenseFundAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await saveExpenseFund(input(form), id);
    return 'Fund saved.';
  });
}
export async function saveExpenseFundTargetAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await saveExpenseFundTarget(input(form), id);
    return 'Fund target saved.';
  });
}
export async function saveExpenseStatementBalanceAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await saveExpenseStatementBalance(input(form), id);
    return 'Statement balance saved.';
  });
}
export async function activateExpenseFundsAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await activateExpenseFunds(input(form), id);
    return 'Fund tracking activated.';
  });
}
export async function saveExpenseFundMappingAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await saveExpenseFundMapping(input(form), id);
    return 'Fund suggestion saved.';
  });
}
export async function confirmExpenseFundAllocationsAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    const result = await confirmExpenseFundAllocations(input(form), id);
    return result.skipped.length
      ? `Confirmed ${result.confirmed_count} allocations. ${result.skipped.length} closed-month entries were skipped.`
      : `Confirmed ${result.confirmed_count} allocations.`;
  });
}
export async function correctExpenseFundOpeningAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await correctExpenseFundOpening(input(form), id);
    return 'Fund opening corrected and re-confirmed.';
  });
}
export async function correctExpenseFundAllocationAction(form: FormData) {
  return runServerAction('/admin/expenses/funds', async (id) => {
    await correctExpenseFundAllocation(input(form), id);
    return 'Fund allocation corrected.';
  });
}
