// Run month-close, statement and petty-cash actions.
'use server';
import { runServerAction } from '@/core/actions/server-action';
import { parseExpenseActionInput as input } from './action-input';
import {
  closeExpenseMonth,
  reopenExpenseMonth,
} from '@/modules/expense/server/book-write-operations';
import {
  assignPettyCash,
  cancelStatementItem,
  matchStatementItem,
  recordCashCount,
  recordStatementItem,
} from '@/modules/expense/server/reconciliation-operations';

export async function closeExpenseMonthAction(form: FormData) {
  return runServerAction('/admin/expenses/reports', async (id) => {
    await closeExpenseMonth(input(form), id);
    return 'Month closed.';
  });
}
export async function reopenExpenseMonthAction(form: FormData) {
  return runServerAction('/admin/expenses/reports', async (id) => {
    await reopenExpenseMonth(input(form), id);
    return 'Month reopened.';
  });
}
export async function recordStatementItemAction(form: FormData) {
  return runServerAction('/admin/expenses/reconciliation', async (id) => {
    await recordStatementItem(input(form), id);
    return 'Statement item added.';
  });
}
export async function matchStatementItemAction(form: FormData) {
  return runServerAction('/admin/expenses/reconciliation', async (id) => {
    await matchStatementItem(input(form), id);
    return 'Statement item matched.';
  });
}
export async function cancelStatementItemAction(form: FormData) {
  return runServerAction('/admin/expenses/reconciliation', async (id) => {
    await cancelStatementItem(input(form), id);
    return 'Statement item cancelled.';
  });
}
export async function assignPettyCashAction(form: FormData) {
  return runServerAction('/admin/expenses/setup', async (id) => {
    await assignPettyCash(input(form), id);
    return 'Petty cash custodian saved.';
  });
}
export async function recordCashCountAction(form: FormData) {
  return runServerAction('/petty-cash', async (id) => {
    await recordCashCount(input(form), id);
    return 'Cash count recorded.';
  });
}
