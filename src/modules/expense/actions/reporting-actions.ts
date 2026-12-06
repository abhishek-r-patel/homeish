// Run P42 vendor, savings and evidence actions.
'use server';
import { runServerAction } from '@/core/actions/server-action';
import { parseExpenseActionInput as input } from './action-input';
import {
  removeExpensePayeeMapping,
  saveExpensePayeeMapping,
} from '@/modules/expense/server/account-settings-operations';
import {
  addExpenseSavingsEvidence,
  changeExpenseSavingsStatus,
  saveExpenseSavings,
  voidExpenseSavingsEvidence,
} from '@/modules/expense/server/savings-operations';

export async function saveExpensePayeeMappingAction(form: FormData) {
  return runServerAction('/admin/expenses/vendor-spend', async (id) => {
    await saveExpensePayeeMapping(input(form), id);
    return 'Payee mapped to vendor.';
  });
}
export async function removeExpensePayeeMappingAction(form: FormData) {
  return runServerAction('/admin/expenses/vendor-spend', async (id) => {
    await removeExpensePayeeMapping(input(form), id);
    return 'Payee mapping removed. Its history is kept.';
  });
}
export async function saveExpenseSavingsAction(form: FormData) {
  return runServerAction('/admin/expenses/savings', async (id) => {
    await saveExpenseSavings(input(form), id);
    return 'Savings initiative saved.';
  });
}
export async function changeExpenseSavingsStatusAction(form: FormData) {
  return runServerAction('/admin/expenses/savings', async (id) => {
    await changeExpenseSavingsStatus(input(form), id);
    return 'Savings status changed.';
  });
}
export async function addExpenseSavingsEvidenceAction(form: FormData) {
  return runServerAction('/admin/expenses/savings', async (id) => {
    await addExpenseSavingsEvidence(input(form), id);
    return 'Savings evidence added.';
  });
}
export async function voidExpenseSavingsEvidenceAction(form: FormData) {
  return runServerAction('/admin/expenses/savings', async (id) => {
    await voidExpenseSavingsEvidence(input(form), id);
    return 'Savings evidence voided. Its history is kept.';
  });
}
