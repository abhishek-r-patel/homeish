// Export authorized P16/P41/P40 Accounts, statement and fund files.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { AppError } from '../../../core/errors';
import { expenseContext, expenseSocietyName } from './operation-context';
import {
  expenseEntriesPageSchema,
  expenseRangeSchema,
  expenseReportSchema,
  expenseWorkspaceSchema,
} from '@/modules/expense/schemas/book-read-validation';
import {
  expenseAgmDraftSchema,
  expenseAuditSchema,
  expenseFinancialPositionSchema,
  expenseMultiYearSchema,
  expenseStatementsSchema,
} from '@/modules/expense/schemas/report-validation';
import {
  expenseVendorSpendInputSchema,
  expenseVendorSpendSchema,
} from '@/modules/expense/schemas/vendor-savings-validation';

export async function exportExpenseEntries(range: unknown) {
  const { context, societyId } = await expenseContext('read');
  const { from, to } = parseModuleInput(expenseRangeSchema, range);
  const rows: z.infer<typeof expenseEntriesPageSchema>['rows'] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await callModuleRpc(
      context,
      'expense_entries_page',
      {
        p_society_id: societyId,
        p_from: from,
        p_to: to,
        p_account_id: null,
        p_limit: 1000,
        p_offset: offset,
      },
      expenseEntriesPageSchema,
      'Could not export the cash and bank book.',
    );
    rows.push(...page.rows);
    if (rows.length >= page.total || page.rows.length === 0) break;
  }
  const report = await callModuleRpc(
    context,
    'expense_report',
    { p_society_id: societyId, p_from: from, p_to: to },
    expenseReportSchema,
    'Could not export the report.',
  );
  return {
    rows,
    report,
    societyName: await expenseSocietyName(context, societyId),
  };
}

export async function exportExpenseVendorSpend(input: unknown) {
  const { context, societyId } = await expenseContext('read');
  const parsed = parseModuleInput(expenseVendorSpendInputSchema, input);
  const report = await callModuleRpc(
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
    'Could not export the vendor spend report.',
  );
  return {
    report,
    societyName: await expenseSocietyName(context, societyId),
  };
}

export async function exportExpenseStatements(range: unknown) {
  const { context, societyId } = await expenseContext('read');
  const parsed = parseModuleInput(expenseRangeSchema, range);
  const statements = await callModuleRpc(
    context,
    'expense_statements',
    { p_society_id: societyId, p_from: parsed.from, p_to: parsed.to },
    expenseStatementsSchema,
    'Could not export the financial statements.',
  );
  return {
    statements,
    societyName: await expenseSocietyName(context, societyId),
  };
}

export async function exportExpenseFinancialPosition(asOf: unknown) {
  const { context, societyId } = await expenseContext('read');
  const parsed = parseModuleInput(z.iso.date(), asOf);
  const position = await callModuleRpc(
    context,
    'expense_financial_position',
    { p_society_id: societyId, p_as_of: parsed },
    expenseFinancialPositionSchema,
    'Could not export the financial-position summary.',
  );
  return {
    position,
    societyName: await expenseSocietyName(context, societyId),
  };
}

export async function exportExpenseAgmDraft(financialYearStart: unknown) {
  const { context, societyId } = await expenseContext('read');
  const parsed = parseModuleInput(
    z.iso.date().refine((value) => value.endsWith('-04-01')),
    financialYearStart,
  );
  const today = await callModuleRpc(
    context,
    'expense_workspace',
    { p_society_id: societyId },
    expenseWorkspaceSchema,
    'Could not load the Accounts date.',
  );
  const yearEnd = new Date(`${parsed}T00:00:00Z`);
  yearEnd.setUTCFullYear(yearEnd.getUTCFullYear() + 1);
  yearEnd.setUTCDate(0);
  const reportEnd = yearEnd.toISOString().slice(0, 10);
  const to = today.today < reportEnd ? today.today : reportEnd;
  const [statements, position, comparison, audit, draft] = await Promise.all([
    callModuleRpc(
      context,
      'expense_statements',
      { p_society_id: societyId, p_from: parsed, p_to: to },
      expenseStatementsSchema,
      'Could not load the AGM finances.',
    ),
    callModuleRpc(
      context,
      'expense_financial_position',
      { p_society_id: societyId, p_as_of: to },
      expenseFinancialPositionSchema,
      'Could not load the AGM financial-position summary.',
    ),
    callModuleRpc(
      context,
      'expense_multi_year',
      { p_society_id: societyId },
      expenseMultiYearSchema,
      'Could not load the AGM comparison.',
    ),
    callModuleRpc(
      context,
      'expense_audit_get',
      { p_society_id: societyId, p_financial_year_start: parsed },
      expenseAuditSchema,
      'Could not load the AGM audit status.',
    ),
    callModuleRpc(
      context,
      'expense_agm_draft',
      { p_society_id: societyId, p_financial_year_start: parsed },
      expenseAgmDraftSchema,
      'Could not load the AGM draft.',
    ),
  ]);
  if (!draft.warning_acknowledged_at) throw new AppError('FORBIDDEN');
  return {
    statements,
    position,
    comparison,
    audit,
    draft,
    societyName: await expenseSocietyName(context, societyId),
  };
}
