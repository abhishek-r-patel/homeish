// Save P16 Accounts settings, setup, categories and reporting mappings.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { expenseContext } from './operation-context';
import {
  expenseAccountInputSchema,
  expenseCategoryInputSchema,
  expenseSettingsInputSchema,
} from '@/modules/expense/schemas/account-validation';
import {
  expenseCategoryDetailsInputSchema,
  expensePayeeMappingInputSchema,
  expensePayeeMappingRemoveInputSchema,
} from '@/modules/expense/schemas/vendor-savings-validation';

export async function saveExpenseSettings(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseSettingsInputSchema, input);
  await callModuleRpc(
    context,
    'expense_settings_update',
    {
      p_society_id: societyId,
      p_approval_threshold_paise: v.thresholdRupees,
      p_billing_income_account_id: v.billingIncomeAccountId,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.object({ updated_at: z.string() }),
    'Choose an active bank account and a valid approval limit.',
  );
}

export async function saveExpenseAccount(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseAccountInputSchema, input);
  return callModuleRpc(
    context,
    'expense_account_save',
    {
      p_society_id: societyId,
      p_account_id: v.accountId,
      p_name: v.name,
      p_account_type: v.accountType,
      p_opening_balance_paise: v.openingBalanceRupees,
      p_opening_on: v.openingOn,
      p_active: v.active,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the account. Opening details are fixed once used, the opening date cannot be in the future, and the billing income account must stay active.',
  );
}

export async function saveExpenseCategory(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseCategoryInputSchema, input);
  return callModuleRpc(
    context,
    'expense_category_save',
    {
      p_society_id: societyId,
      p_category_id: v.categoryId,
      p_name: v.name,
      p_active: v.active,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the category name.',
  );
}

export async function saveExpenseCategoryDetails(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expenseCategoryDetailsInputSchema, input);
  return callModuleRpc(
    context,
    'expense_category_details_save',
    {
      p_society_id: societyId,
      p_category_id: parsed.categoryId,
      p_detail_group: parsed.detailGroup,
      p_cost_nature: parsed.costNature,
      p_owner_user_id: parsed.ownerUserId,
      p_detail_description: parsed.detailDescription,
      p_expected_version: parsed.expectedVersion,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the category details and choose an active admin or committee owner.',
  );
}

export async function saveExpensePayeeMapping(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expensePayeeMappingInputSchema, input);
  return callModuleRpc(
    context,
    'expense_payee_mapping_save',
    {
      p_society_id: societyId,
      p_payee: parsed.payee,
      p_vendor_id: parsed.vendorId,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose an active vendor and check the payee mapping.',
  );
}

export async function removeExpensePayeeMapping(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expensePayeeMappingRemoveInputSchema, input);
  return callModuleRpc(
    context,
    'expense_payee_mapping_remove',
    {
      p_society_id: societyId,
      p_mapping_id: parsed.mappingId,
      p_reason: parsed.reason,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Give a reason for removing this payee mapping.',
  );
}
