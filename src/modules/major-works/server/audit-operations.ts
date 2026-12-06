// Read and save P50 structural audits and file records.
import 'server-only';
import { z } from 'zod';
import { AppError } from '../../../core/errors';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  FILE_CONTENT_TYPES,
  verifyFileAttachment,
} from '../../../core/files/attachments';
import { contextFor } from './operation-context';
import {
  majorWorksAuditInputSchema,
  majorWorksAuditsSchema,
  majorWorksAuditVoidInputSchema,
} from '@/modules/major-works/schemas/audit-validation';

export async function listMajorWorksAudits() {
  const { context, societyId } = await contextFor('admin_read');
  const result = await callModuleRpc(
    context,
    'major_works_audits_list',
    { p_society_id: societyId },
    majorWorksAuditsSchema,
    'Could not load structural audits.',
  );
  return {
    ...result,
    audits: await Promise.all(
      result.audits.map(async (audit) => {
        if (!audit.report_path) return { ...audit, report_url: null };
        const { data, error } = await context.db.storage
          .from('major-works-files')
          .createSignedUrl(audit.report_path, 300);
        if (error || !data) {
          throw new Error('Could not open the private structural audit.', {
            cause: error,
          });
        }
        return { ...audit, report_url: data.signedUrl };
      }),
    ),
  };
}

export async function saveMajorWorksAudit(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksAuditInputSchema, input);
  if (value.reportPath) {
    if (!context.userId) throw new AppError('FORBIDDEN');
    await verifyFileAttachment(context, {
      bucket: 'major-works-files',
      contentTypes: FILE_CONTENT_TYPES,
      maxBytes: 10 * 1024 * 1024,
      ownerPath: `${societyId}/${context.userId}/audits`,
      path: value.reportPath,
      societyId,
    });
  }
  return callModuleRpc(
    context,
    'major_works_audit_save',
    {
      p_society_id: societyId,
      p_audit_id: value.auditId,
      p_audit_on: value.auditOn,
      p_auditor_name: value.auditorName,
      p_findings: value.findings,
      p_rating: value.rating,
      p_report_path: value.reportPath,
      p_repair_status: value.repairStatus,
      p_next_due_on: value.nextDueOn,
      p_project_ids: value.projectIds,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the audit date, findings, rating, report, repair status and due date.',
  );
}

export async function voidMajorWorksAudit(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksAuditVoidInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_audit_void',
    {
      p_society_id: societyId,
      p_audit_id: value.auditId,
      p_reason: value.reason,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Give a reason for voiding this structural audit.',
  );
}
