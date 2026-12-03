// Save P41 audit, objection, AGM draft and reporting settings.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { expenseContext } from './operation-context';
import {
  expenseAgmDraftInputSchema,
  expenseAgmSettingsInputSchema,
  expenseAuditAcknowledgeInputSchema,
  expenseAuditObjectionInputSchema,
  expenseAuditQueryInputSchema,
  expenseAuditYearInputSchema,
} from '@/modules/expense/schemas/audit-input-validation';

export async function acknowledgeExpenseAuditWarning(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expenseAuditAcknowledgeInputSchema, input);
  return callModuleRpc(
    context,
    'expense_audit_warning_acknowledge',
    {
      p_society_id: societyId,
      p_acknowledged: parsed.acknowledged,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.iso.datetime({ offset: true }),
    'Acknowledge the audit and AGM warning.',
  );
}

export async function saveExpenseAuditYear(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expenseAuditYearInputSchema, input);
  return callModuleRpc(
    context,
    'expense_audit_year_save',
    {
      p_society_id: societyId,
      p_year_id: parsed.yearId,
      p_financial_year_start: parsed.financialYearStart,
      p_auditor_name: parsed.auditorName,
      p_auditor_firm: parsed.auditorFirm,
      p_appointed_on: parsed.appointedOn,
      p_appointment_reference: parsed.appointmentReference,
      p_appointment_document_id: parsed.appointmentDocumentId,
      p_report_received_on: parsed.reportReceivedOn,
      p_placed_before_agm_on: parsed.placedBeforeAgmOn,
      p_filed_on: parsed.filedOn,
      p_opinion: parsed.opinion,
      p_opinion_text: parsed.opinionText,
      p_expected_version: parsed.expectedVersion,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the audit year, report dates, copied opinion and warning acknowledgement.',
  );
}

export async function saveExpenseAuditQuery(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expenseAuditQueryInputSchema, input);
  return callModuleRpc(
    context,
    'expense_audit_query_save',
    {
      p_society_id: societyId,
      p_query_id: parsed.queryId,
      p_audit_year_id: parsed.auditYearId,
      p_query_number: parsed.queryNumber,
      p_query_date: parsed.queryDate,
      p_area: parsed.area,
      p_question: parsed.question,
      p_assignee_user_id: parsed.assigneeUserId,
      p_due_date: parsed.dueDate,
      p_response: parsed.response,
      p_response_date: parsed.responseDate,
      p_expected_version: parsed.expectedVersion,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the query, assignee, due date and response.',
  );
}

export async function saveExpenseAuditObjection(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expenseAuditObjectionInputSchema, input);
  return callModuleRpc(
    context,
    'expense_audit_objection_save',
    {
      p_society_id: societyId,
      p_objection_id: parsed.objectionId,
      p_audit_year_id: parsed.auditYearId,
      p_description: parsed.description,
      p_owner_user_id: parsed.ownerUserId,
      p_due_date: parsed.dueDate,
      p_correction_note: parsed.correctionNote,
      p_corrected_on: parsed.correctedOn,
      p_evidence_document_id: parsed.evidenceDocumentId,
      p_expected_version: parsed.expectedVersion,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the objection, owner, correction and evidence document.',
  );
}

export async function saveExpenseAgmDraft(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expenseAgmDraftInputSchema, input);
  return callModuleRpc(
    context,
    'expense_agm_draft_save',
    {
      p_society_id: societyId,
      p_draft_id: parsed.draftId,
      p_financial_year_start: parsed.financialYearStart,
      p_written_sections: parsed.writtenSections,
      p_expected_version: parsed.expectedVersion,
      p_client_request_id: parsed.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the AGM sections and acknowledge the warning.',
  );
}

export async function saveExpenseAgmSettings(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const parsed = parseModuleInput(expenseAgmSettingsInputSchema, input);
  return callModuleRpc(
    context,
    'expense_agm_settings_save',
    {
      p_society_id: societyId,
      p_sections: parsed.sections,
      p_expected_updated_at: parsed.expectedUpdatedAt,
      p_request_trace: requestId,
    },
    z.iso.datetime({ offset: true }),
    'Choose the AGM report sections and refresh if the settings changed.',
  );
}
