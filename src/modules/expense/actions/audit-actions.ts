// Run P41 audit and AGM-draft actions.
'use server';
import { runServerAction } from '@/core/actions/server-action';
import { parseExpenseActionInput as input } from './action-input';
import {
  acknowledgeExpenseAuditWarning,
  saveExpenseAgmDraft,
  saveExpenseAuditObjection,
  saveExpenseAuditQuery,
  saveExpenseAuditYear,
} from '@/modules/expense/server/audit-operations';

export async function acknowledgeExpenseAuditWarningAction(form: FormData) {
  return runServerAction('/admin/expenses/audit', async (id) => {
    await acknowledgeExpenseAuditWarning(input(form), id);
    return 'Audit and AGM warning acknowledged.';
  });
}
export async function saveExpenseAuditYearAction(form: FormData) {
  return runServerAction('/admin/expenses/audit', async (id) => {
    await saveExpenseAuditYear(input(form), id);
    return 'Audit year saved.';
  });
}
export async function saveExpenseAuditQueryAction(form: FormData) {
  return runServerAction('/admin/expenses/audit', async (id) => {
    await saveExpenseAuditQuery(input(form), id);
    return 'Audit query saved.';
  });
}
export async function saveExpenseAuditObjectionAction(form: FormData) {
  return runServerAction('/admin/expenses/audit', async (id) => {
    await saveExpenseAuditObjection(input(form), id);
    return 'Audit objection saved.';
  });
}
export async function saveExpenseAgmDraftAction(form: FormData) {
  return runServerAction('/admin/expenses/agm-report', async (id) => {
    await saveExpenseAgmDraft(input(form), id);
    return 'AGM draft saved.';
  });
}
