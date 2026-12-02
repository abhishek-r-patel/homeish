// Save P40 fund setup, mappings, allocations and corrections.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { expenseContext } from './operation-context';
import { expenseFundAllocationResultSchema } from '@/modules/expense/schemas/fund-activity-validation';
import {
  expenseFundActivationInputSchema,
  expenseFundAllocationCorrectionInputSchema,
  expenseFundAllocationInputSchema,
  expenseFundInputSchema,
  expenseFundMappingInputSchema,
  expenseFundOpeningCorrectionInputSchema,
} from '@/modules/expense/schemas/fund-input-validation';

export async function saveExpenseFund(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_save',
    {
      p_society_id: societyId,
      p_fund_id: v.fundId,
      p_name: v.name,
      p_active: v.active,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the fund name. A fund can be deactivated but not removed once it is used.',
  );
}

export async function activateExpenseFunds(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundActivationInputSchema, input);
  return callModuleRpc(
    context,
    'expense_funds_activate',
    {
      p_society_id: societyId,
      p_cutover_on: v.cutoverOn,
      p_allocations: v.allocations.map((allocation) => ({
        fund_id: allocation.fundId,
        amount_paise: allocation.amountRupees,
      })),
      p_acknowledged: v.acknowledged,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the cutover, close the previous month, acknowledge the warning and keep the fund openings within the non-negative Accounts total.',
  );
}

export async function saveExpenseFundMapping(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundMappingInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_mapping_save',
    {
      p_society_id: societyId,
      p_source_kind: v.sourceKind,
      p_source_id: v.sourceId,
      p_income_kind: v.incomeKind,
      p_fund_id: v.fundId,
      p_expected_updated_at: v.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose an active fund and a valid expense category or income type.',
  );
}

export async function confirmExpenseFundAllocations(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundAllocationInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_allocations_confirm',
    {
      p_society_id: societyId,
      p_items: v.items.map((item) => ({
        entry_id: item.entryId,
        allocations: item.allocations.map((allocation) => ({
          fund_id: allocation.fundId,
          amount_paise: allocation.amountRupees,
        })),
      })),
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    expenseFundAllocationResultSchema,
    'Check the allocations. Each entry must equal its allocation total, and closed months are listed as skipped.',
  );
}

export async function correctExpenseFundOpening(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundOpeningCorrectionInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_opening_correct',
    {
      p_society_id: societyId,
      p_allocations: v.allocations.map((allocation) => ({
        fund_id: allocation.fundId,
        amount_paise: allocation.amountRupees,
      })),
      p_reason: v.reason,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Give a reason, close the previous month and keep the corrected opening within the current non-negative Accounts total.',
  );
}

export async function correctExpenseFundAllocation(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const v = parseModuleInput(expenseFundAllocationCorrectionInputSchema, input);
  return callModuleRpc(
    context,
    'expense_fund_allocation_correct',
    {
      p_society_id: societyId,
      p_entry_id: v.entryId,
      p_allocations: v.allocations.map((allocation) => ({
        fund_id: allocation.fundId,
        amount_paise: allocation.amountRupees,
      })),
      p_reason: v.reason,
      p_client_request_id: v.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Give a reason, reopen the month if closed, and keep the corrected split equal to the Accounts entry.',
  );
}
