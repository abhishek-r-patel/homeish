// Run P16 expense, approval, income, reversal and transfer actions.
'use server';
import { runServerAction } from '@/core/actions/server-action';
import { parseExpenseActionInput as input } from './action-input';
import {
  decideExpense,
  recordExpense,
  recordExpenseTransfer,
  recordIncome,
  reverseExpenseEntry,
  reverseExpenseTransfer,
} from '@/modules/expense/server/book-write-operations';

export async function recordExpenseAction(form: FormData) {
  return runServerAction('/admin/expenses', async (id) => {
    const result = await recordExpense(input(form), id);
    return result.status === 'posted'
      ? 'Expense posted to the books.'
      : 'Expense sent for committee approval.';
  });
}
export async function decideExpenseAction(form: FormData) {
  return runServerAction('/admin/expenses', async (id) => {
    const result = await decideExpense(input(form), id);
    return result.status === 'posted'
      ? 'Expense approved and posted.'
      : 'Expense rejected.';
  });
}
export async function recordIncomeAction(form: FormData) {
  return runServerAction('/admin/expenses', async (id) => {
    await recordIncome(input(form), id);
    return 'Income recorded.';
  });
}
export async function reverseEntryAction(form: FormData) {
  return runServerAction('/admin/expenses', async (id) => {
    await reverseExpenseEntry(input(form), id);
    return 'Reversal recorded.';
  });
}
export async function recordTransferAction(form: FormData) {
  return runServerAction('/admin/expenses', async (id) => {
    await recordExpenseTransfer(input(form), id);
    return 'Transfer recorded between the two accounts.';
  });
}
export async function reverseTransferAction(form: FormData) {
  return runServerAction('/admin/expenses', async (id) => {
    await reverseExpenseTransfer(input(form), id);
    return 'Both transfer entries reversed.';
  });
}
