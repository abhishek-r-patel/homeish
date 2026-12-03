// Run P50 repair-forecast item and fund-gap actions.
'use server';
import { runServerAction } from '@/core/actions/server-action';
import { parseExpenseActionInput as input } from './action-input';
import {
  saveExpenseRepairForecastItem,
  archiveExpenseRepairForecastItem,
  setExpenseRepairForecastFund,
} from '@/modules/expense/server/repair-forecast-operations';

export async function saveExpenseRepairForecastItemAction(form: FormData) {
  return runServerAction('/admin/expenses/funds/forecast', async (id) => {
    await saveExpenseRepairForecastItem(input(form), id);
    return 'Repair forecast item saved.';
  });
}
export async function archiveExpenseRepairForecastItemAction(form: FormData) {
  return runServerAction('/admin/expenses/funds/forecast', async (id) => {
    await archiveExpenseRepairForecastItem(input(form), id);
    return 'Repair forecast item updated. Its history is kept.';
  });
}
export async function setExpenseRepairForecastFundAction(form: FormData) {
  return runServerAction('/admin/expenses/funds/forecast', async (id) => {
    await setExpenseRepairForecastFund(input(form), id);
    return 'Forecast gap fund updated.';
  });
}
