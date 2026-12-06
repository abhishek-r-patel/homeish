// Read P16 workspace, expense, report and P41/P42 display snapshots.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { getModuleSettingAccess } from '../../../core/modules/setting-access';
import {
  EXPENSE_PAGE_SIZE,
  expenseContext,
  pageOffset,
  signReceipt,
  withReceiptUrls,
} from './operation-context';
import { EXPENSE_STATUSES } from '@/modules/expense/schemas/account-validation';
import {
  expenseEntriesPageSchema,
  expensePageSchema,
  expenseRangeSchema,
  expenseReportSchema,
  expenseWorkspaceSchema,
} from '@/modules/expense/schemas/book-read-validation';
import {
  expenseFundsActivitySchema,
  expenseFundsWorkspaceSchema,
} from '@/modules/expense/schemas/fund-activity-validation';
import {
  expenseBillingCollectionSuggestionsSchema,
  expenseFundBillingMappingsSchema,
} from '@/modules/expense/schemas/fund-deposit-validation';
import { expenseFundCutoverQuerySchema } from '@/modules/expense/schemas/fund-input-validation';
import {
  expenseAgmDraftSchema,
  expenseAuditSchema,
  expenseFinancialPositionSchema,
  expenseMultiYearSchema,
  expenseStatementsSchema,
} from '@/modules/expense/schemas/report-validation';
import {
  expenseSavingsDetailSchema,
  expenseSavingsListSchema,
  expenseVendorSpendInputSchema,
  expenseVendorSpendSchema,
} from '@/modules/expense/schemas/vendor-savings-validation';

export async function getExpenseWorkspace() {
  const { context, societyId } = await expenseContext('read');
  const [workspace, pending, settingAccess] = await Promise.all([
    callModuleRpc(
      context,
      'expense_workspace',
      { p_society_id: societyId },
      expenseWorkspaceSchema,
      'Could not load society accounts.',
    ),
    callModuleRpc(
      context,
      'expense_expenses_page',
      {
        p_society_id: societyId,
        p_status: 'pending_approval',
        p_limit: 100,
        p_offset: 0,
      },
      expensePageSchema,
      'Could not load expenses awaiting approval.',
    ),
    getModuleSettingAccess('expense', context),
  ]);
  return {
    ...workspace,
    pending: await withReceiptUrls(context, pending.rows),
    pendingTotal: pending.total,
    settingsAccess: Object.fromEntries(settingAccess),
  };
}

export async function listExpenses(status: string | undefined, page: number) {
  const { context, societyId } = await expenseContext('read');
  const filter = z.enum(EXPENSE_STATUSES).safeParse(status);
  const result = await callModuleRpc(
    context,
    'expense_expenses_page',
    {
      p_society_id: societyId,
      p_status: filter.success ? filter.data : null,
      p_limit: EXPENSE_PAGE_SIZE,
      p_offset: pageOffset(page),
    },
    expensePageSchema,
    'Could not load expenses.',
  );
  return { ...result, rows: await withReceiptUrls(context, result.rows) };
}

export async function listExpenseEntries(
  range: unknown,
  accountId: string | null,
  page: number,
) {
  const { context, societyId } = await expenseContext('read');
  const { from, to } = parseModuleInput(expenseRangeSchema, range);
  const account = z.uuid().nullable().safeParse(accountId);
  const result = await callModuleRpc(
    context,
    'expense_entries_page',
    {
      p_society_id: societyId,
      p_from: from,
      p_to: to,
      p_account_id: account.success ? account.data : null,
      p_limit: EXPENSE_PAGE_SIZE,
      p_offset: pageOffset(page),
    },
    expenseEntriesPageSchema,
    'Could not load the cash and bank book.',
  );
  return { ...result, rows: await withReceiptUrls(context, result.rows) };
}

export async function getExpenseReport(range: unknown) {
  const { context, societyId } = await expenseContext('read');
  const { from, to } = parseModuleInput(expenseRangeSchema, range);
  return callModuleRpc(
    context,
    'expense_report',
    { p_society_id: societyId, p_from: from, p_to: to },
    expenseReportSchema,
    'Choose a valid report range of up to two years.',
  );
}

export async function getExpenseVendorSpend(input: unknown) {
  const { context, societyId } = await expenseContext('read');
  const parsed = parseModuleInput(expenseVendorSpendInputSchema, input);
  return callModuleRpc(
    context,
    'expense_vendor_spend_report',
    {
      p_society_id: societyId,
      p_from: parsed.from,
      p_to: parsed.to,
      p_category_id: parsed.categoryId,
      p_group: parsed.group,
      p_cost_nature: parsed.costNature,
    },
    expenseVendorSpendSchema,
    'Choose a valid vendor-spend range and filters.',
  );
}

export async function listExpenseSavings() {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_savings_list',
    { p_society_id: societyId },
    expenseSavingsListSchema,
    'Could not load savings initiatives.',
  );
}

export async function getExpenseSavings(id: unknown) {
  const { context, societyId } = await expenseContext('read');
  const initiativeId = parseModuleInput(z.uuid(), id);
  const detail = await callModuleRpc(
    context,
    'expense_savings_get',
    { p_society_id: societyId, p_initiative_id: initiativeId },
    expenseSavingsDetailSchema,
    'Could not load this savings initiative.',
  );
  return {
    ...detail,
    evidence: await Promise.all(
      detail.evidence.map(async (evidence) => ({
        ...evidence,
        fileUrl: await signReceipt(context, evidence.file_path),
      })),
    ),
  };
}

export async function getExpenseStatements(range: unknown) {
  const { context, societyId } = await expenseContext('read');
  const parsed = parseModuleInput(expenseRangeSchema, range);
  return callModuleRpc(
    context,
    'expense_statements',
    { p_society_id: societyId, p_from: parsed.from, p_to: parsed.to },
    expenseStatementsSchema,
    'Choose a valid statement range of up to two years.',
  );
}

export async function getExpenseFinancialPosition(asOf: unknown) {
  const { context, societyId } = await expenseContext('read');
  const parsed = parseModuleInput(z.iso.date(), asOf);
  return callModuleRpc(
    context,
    'expense_financial_position',
    { p_society_id: societyId, p_as_of: parsed },
    expenseFinancialPositionSchema,
    'Choose today or an earlier financial-position date.',
  );
}

export async function getExpenseMultiYear() {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_multi_year',
    { p_society_id: societyId },
    expenseMultiYearSchema,
    'Could not load the five-year comparison.',
  );
}

export async function getExpenseAudit(financialYearStart: unknown) {
  const { context, societyId } = await expenseContext('read');
  const parsed = parseModuleInput(
    z.iso.date().refine((value) => value.endsWith('-04-01')),
    financialYearStart,
  );
  return callModuleRpc(
    context,
    'expense_audit_get',
    {
      p_society_id: societyId,
      p_financial_year_start: parsed,
    },
    expenseAuditSchema,
    'Choose an April-to-March financial year.',
  );
}

export async function getExpenseAgmDraft(financialYearStart: unknown) {
  const { context, societyId } = await expenseContext('read');
  const parsed = parseModuleInput(
    z.iso.date().refine((value) => value.endsWith('-04-01')),
    financialYearStart,
  );
  return callModuleRpc(
    context,
    'expense_agm_draft',
    {
      p_society_id: societyId,
      p_financial_year_start: parsed,
    },
    expenseAgmDraftSchema,
    'Choose an April-to-March financial year.',
  );
}

export async function getExpenseFunds(cutover: unknown) {
  const { context, societyId } = await expenseContext('read');
  const parsed = expenseFundCutoverQuerySchema.safeParse(cutover);
  return callModuleRpc(
    context,
    'expense_funds_workspace',
    {
      p_society_id: societyId,
      p_cutover_on: parsed.success ? (parsed.data ?? null) : null,
    },
    expenseFundsWorkspaceSchema,
    'Could not load society funds.',
  );
}

export async function getExpenseFundActivity(page: number) {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_funds_activity_transfers',
    {
      p_society_id: societyId,
      p_limit: 50,
      p_offset: pageOffset(page),
    },
    expenseFundsActivitySchema,
    'Could not load fund balances and allocations.',
  );
}

export async function getExpenseFundBillingMappings() {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_fund_billing_mappings_list',
    { p_society_id: societyId },
    expenseFundBillingMappingsSchema,
    'Could not load Billing charge fund mappings.',
  );
}

export async function getExpenseBillingCollectionSuggestions() {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_billing_collection_suggestions',
    { p_society_id: societyId, p_limit: 200 },
    expenseBillingCollectionSuggestionsSchema,
    'Could not load Billing collection suggestions.',
  );
}

// Exports read every entry in the range, a page at a time.
