// Run P42.5 draft, approval, change and settings actions.
'use server';
import { runServerAction } from '@/core/actions/server-action';
import { parseExpenseActionInput as input } from './action-input';
import { saveMaintenanceScenario } from '@/modules/expense/server/scenario-operations';
import { recordMaintenanceScenarioApproval } from '@/modules/expense/server/scenario-operations';
import {
  saveExpenseBudgetDraft,
  approveExpenseBudget,
  discardExpenseBudget,
  recordExpenseBudgetChange,
  saveExpenseBudgetSettings,
  voidExpenseBudgetChange,
} from '@/modules/expense/server/budget-operations';

export async function saveExpenseBudgetDraftAction(form: FormData) {
  return runServerAction('/admin/expenses/budget', async (id) => {
    await saveExpenseBudgetDraft(input(form), id);
    return 'Budget draft saved.';
  });
}
export async function approveExpenseBudgetAction(form: FormData) {
  return runServerAction('/admin/expenses/budget', async (id) => {
    await approveExpenseBudget(input(form), id);
    return 'Budget approved. Its figures are now locked.';
  });
}
export async function discardExpenseBudgetAction(form: FormData) {
  return runServerAction('/admin/expenses/budget', async (id) => {
    await discardExpenseBudget(input(form), id);
    return 'Budget draft discarded. Its record is kept.';
  });
}
export async function recordExpenseBudgetChangeAction(form: FormData) {
  return runServerAction('/admin/expenses/budget', async (id) => {
    await recordExpenseBudgetChange(input(form), id);
    return 'Budget change recorded.';
  });
}
export async function saveExpenseBudgetSettingsAction(form: FormData) {
  return runServerAction('/admin/expenses/budget', async (id) => {
    await saveExpenseBudgetSettings(input(form), id);
    return 'Budget settings saved.';
  });
}
export async function voidExpenseBudgetChangeAction(form: FormData) {
  return runServerAction('/admin/expenses/budget', async (id) => {
    await voidExpenseBudgetChange(input(form), id);
    return 'Budget change cancelled. Its history is kept.';
  });
}

export async function saveMaintenanceScenarioAction(form: FormData) {
  return runServerAction('/admin/expenses/budget', async (id) => {
    const versionId = await saveMaintenanceScenario(input(form), id);
    return {
      data: versionId,
      message: 'Maintenance comparison saved. No charges or bills changed.',
    };
  });
}

export async function recordMaintenanceScenarioApprovalAction(form: FormData) {
  return runServerAction('/admin/expenses/budget', async (id) => {
    await recordMaintenanceScenarioApproval(input(form), id);
    return 'Outside maintenance approval recorded. No rates were transferred.';
  });
}
