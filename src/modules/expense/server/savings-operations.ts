// Save P42 savings initiatives, evidence and status history.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  FILE_CONTENT_TYPES,
  verifyFileAttachment,
} from '../../../core/files/attachments';
import { expenseContext } from './operation-context';
import {
  expenseSavingsEvidenceInputSchema,
  expenseSavingsEvidenceVoidInputSchema,
  expenseSavingsInputSchema,
  expenseSavingsStatusInputSchema,
} from '@/modules/expense/schemas/vendor-savings-validation';

export async function saveExpenseSavings(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expenseSavingsInputSchema, input);
  return callModuleRpc(
    context,
    'expense_savings_save',
    {
      p_society_id: societyId,
      p_initiative_id: parsed.initiativeId,
      p_title: parsed.title,
      p_description: parsed.description,
      p_kind: parsed.kind,
      p_owner_user_id: parsed.ownerUserId,
      p_category_id: parsed.categoryId,
      p_vendor_id: parsed.vendorId,
      p_baseline_annual_paise: parsed.baselineAnnualRupees,
      p_expected_annual_paise: parsed.expectedAnnualRupees,
      p_expected_version: parsed.expectedVersion,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the savings initiative and its active owner, category and vendor.',
  );
}

export async function changeExpenseSavingsStatus(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expenseSavingsStatusInputSchema, input);
  return callModuleRpc(
    context,
    'expense_savings_status_change',
    {
      p_society_id: societyId,
      p_initiative_id: parsed.initiativeId,
      p_to_status: parsed.status,
      p_reason: parsed.reason,
      p_expected_version: parsed.expectedVersion,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the status change and evidence. Dropping or restoring needs a reason.',
  );
}

export async function addExpenseSavingsEvidence(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expenseSavingsEvidenceInputSchema, input);
  if (parsed.filePath) {
    await verifyFileAttachment(context, {
      bucket: 'expense-files',
      contentTypes: FILE_CONTENT_TYPES,
      ownerPath: `${societyId}/savings/${parsed.initiativeId}`,
      path: parsed.filePath,
      societyId,
    });
  }
  return callModuleRpc(
    context,
    'expense_savings_evidence_add',
    {
      p_society_id: societyId,
      p_initiative_id: parsed.initiativeId,
      p_amount_paise: parsed.amountRupees,
      p_evidenced_on: parsed.evidencedOn,
      p_note: parsed.note,
      p_entry_id: parsed.entryId,
      p_vendor_bill_id: parsed.vendorBillId,
      p_vendor_contract_id: parsed.vendorContractId,
      p_file_path: parsed.filePath,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the evidence date, amount, note, source link and attachment.',
  );
}

export async function voidExpenseSavingsEvidence(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expenseSavingsEvidenceVoidInputSchema, input);
  return callModuleRpc(
    context,
    'expense_savings_evidence_void',
    {
      p_society_id: societyId,
      p_evidence_id: parsed.evidenceId,
      p_reason: parsed.reason,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Give a reason for voiding this evidence record.',
  );
}
