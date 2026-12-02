// Run P16 account and category setup actions.
'use server';
import { runServerAction } from '@/core/actions/server-action';
import { parseExpenseActionInput as input } from './action-input';
import {
  saveExpenseAccount,
  saveExpenseCategory,
  saveExpenseCategoryDetails,
  saveExpenseSettings,
} from '@/modules/expense/server/account-settings-operations';
import { saveExpenseAgmSettings } from '@/modules/expense/server/audit-operations';

export async function saveExpenseAccountAction(form: FormData) {
  return runServerAction('/admin/expenses/setup', async (id) => {
    await saveExpenseAccount(input(form), id);
    return 'Account saved.';
  });
}
export async function saveExpenseCategoryAction(form: FormData) {
  return runServerAction('/admin/expenses/setup', async (id) => {
    await saveExpenseCategory(input(form), id);
    return 'Category saved.';
  });
}
export async function saveExpenseCategoryDetailsAction(form: FormData) {
  return runServerAction('/admin/expenses/setup', async (id) => {
    await saveExpenseCategoryDetails(input(form), id);
    return 'Category details saved.';
  });
}
export async function saveExpenseSettingsAction(form: FormData) {
  return runServerAction('/admin/expenses/setup', async (id) => {
    await saveExpenseSettings(input(form), id);
    return 'Account settings saved.';
  });
}
export async function saveExpenseAgmSettingsAction(form: FormData) {
  return runServerAction('/admin/expenses/setup', async (id) => {
    await saveExpenseAgmSettings(input(form), id);
    return 'AGM report sections saved.';
  });
}
