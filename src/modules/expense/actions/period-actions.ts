// Run month-close, statement and petty-cash actions.
'use server';
import { runServerAction } from '@/core/actions/server-action';
import { parseExpenseActionInput as input } from './action-input';
import {
  closeExpenseMonth,
  reopenExpenseMonth,
} from '@/modules/expense/server/book-write-operations';
import {
  allocateStatementMatches,
  assignPettyCash,
  cancelStatementItem,
  matchStatementItem,
  recordCashCount,
  recordStatementItem,
  undoStatementAllocation,
} from '@/modules/expense/server/reconciliation-operations';
import {
  confirmStatementRows,
  saveStatementLayout,
} from '@/modules/expense/server/statement-import-operations';
import {
  createExpenseYearReview,
  publishExpenseReview,
  withdrawExpenseReview,
} from '@/modules/expense/server/close-review-operations';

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
export async function saveStatementLayoutAction(form: FormData) {
  return runServerAction('/admin/expenses/reconciliation', async (id) => {
    await saveStatementLayout(input(form), id);
    return 'Statement layout saved.';
  });
}
export async function confirmStatementRowsAction(form: FormData) {
  return runServerAction('/admin/expenses/reconciliation', async (id) => {
    const result = await confirmStatementRows(input(form), id);
    return result.replayed
      ? 'Statement selection was already added.'
      : 'Added to statement. The import is not labelled reconciled.';
  });
}
export async function allocateStatementMatchesAction(form: FormData) {
  return runServerAction('/admin/expenses/reconciliation', async (id) => {
    await allocateStatementMatches(input(form), id);
    return 'Statement evidence matched. No money was moved.';
  });
}
export async function undoStatementAllocationAction(form: FormData) {
  return runServerAction('/admin/expenses/reconciliation', async (id) => {
    await undoStatementAllocation(input(form), id);
    return 'Match undone. The statement and books were not changed.';
  });
}
export async function reviewExpenseYearAction(form: FormData) {
  return runServerAction('/admin/expenses/reports', async (id) => {
    await createExpenseYearReview(input(form), id);
    return 'Financial year reviewed. Review is not a certification.';
  });
}
export async function publishExpenseReviewAction(form: FormData) {
  return runServerAction('/admin/expenses/reports', async (id) => {
    await publishExpenseReview(input(form), id);
    return 'Reviewed society totals published to active residents.';
  });
}
export async function withdrawExpenseReviewAction(form: FormData) {
  return runServerAction('/admin/expenses/reports', async (id) => {
    await withdrawExpenseReview(input(form), id);
    return 'Resident totals withdrawn.';
  });
}
