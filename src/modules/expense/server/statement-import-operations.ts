// Authorize P78A layout saves and atomically confirm reviewed statement selections.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '@/core/db/validated-rpc';
import {
  statementConfirmInputSchema,
  statementLayoutInputSchema,
  statementMappingSchema,
} from '@/modules/expense/schemas/statement-import';
import { expenseContext } from './operation-context';

const layoutsSchema = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    format: z.enum(['csv', 'pdf']),
    version: z.number().int().positive(),
    mapping: statementMappingSchema,
  }),
);
const importResultSchema = z.object({
  batch_id: z.uuid(),
  selected_row_count: z.number().int().nonnegative(),
  excluded_row_count: z.number().int().nonnegative(),
  selected_in_paise: z.number().int().nonnegative(),
  selected_out_paise: z.number().int().nonnegative(),
  replayed: z.boolean(),
});

export async function getStatementLayouts(accountId: string) {
  const { context, societyId } = await expenseContext('read');
  const account = parseModuleInput(z.uuid(), accountId);
  return callModuleRpc(
    context,
    'expense_statement_layouts_get',
    { p_society_id: societyId, p_account_id: account },
    layoutsSchema,
    'Could not load statement layouts.',
  );
}

export async function saveStatementLayout(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const value = parseModuleInput(statementLayoutInputSchema, input);
  return callModuleRpc(
    context,
    'expense_statement_layout_save',
    {
      p_society_id: societyId,
      p_account_id: value.accountId,
      p_name: value.name,
      p_format: value.format,
      p_mapping: value.mapping,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the statement layout and choose an active bank account.',
  );
}

export async function confirmStatementRows(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const value = parseModuleInput(statementConfirmInputSchema, input);
  return callModuleRpc(
    context,
    'expense_statement_rows_confirm',
    {
      p_society_id: societyId,
      p_account_id: value.accountId,
      p_layout_id: value.layoutId,
      p_file_fingerprint: value.fileFingerprint,
      p_format: value.format,
      p_controls: {
        page_count: value.controls.pageCount,
        source_row_count: value.controls.sourceRowCount,
        opening_balance_paise: value.controls.openingBalancePaise,
        credit_control_paise: value.controls.creditControlPaise,
        debit_control_paise: value.controls.debitControlPaise,
        closing_balance_paise: value.controls.closingBalancePaise,
      },
      p_rows: value.rows.map((row) => ({
        statement_date: row.statementDate,
        reference: row.reference,
        party: row.party,
        direction: row.direction,
        amount_paise: row.amountPaise,
        source_page: row.sourcePage,
        source_row: row.sourceRow,
        running_balance_paise: row.runningBalancePaise,
        row_fingerprint: row.rowFingerprint,
        verified_transaction_id: row.verifiedTransactionId,
        duplicate_reason: row.duplicateReason,
      })),
      p_excluded_row_count: value.excludedRowCount,
      p_excluded_in_paise: value.excludedInPaise,
      p_excluded_out_paise: value.excludedOutPaise,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    importResultSchema,
    'Check the reviewed rows, balances and file replay details. No partial batch was saved.',
  );
}
