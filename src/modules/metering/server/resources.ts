// Authorise operational resource operations and validate their transactional database contracts.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  AppError,
  ValidationError,
  createRequestId,
} from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { enforceRateLimit } from '../../../core/rate-limit';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';
import {
  meteringResourceAssignmentInputSchema,
  meteringResourceInputSchema,
  meteringResourceLogInputSchema,
  meteringResourceLogsSchema,
  meteringResourceRegistrySchema,
  meteringResourceReviewInputSchema,
  meteringSeasonalCheckInputSchema,
  meteringSeasonalTemplateInputSchema,
  meteringSeasonalWorkspaceSchema,
  meteringFindingReviewInputSchema,
  meteringFindingSubmitInputSchema,
  type MeteringResourceWorkspace,
} from '../schemas/resources';
import {
  parseMeteringResourceCsv,
  requireValidMeteringResourceImport,
} from './resource-imports';

async function getContext(
  permission: string,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'metering', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit(
      'otherWritesUserMinute',
      context.userId,
      context.requestId,
    );
  }
  return { context, societyId: context.societyId };
}

async function getRegistry(context: Awaited<ReturnType<typeof getContext>>) {
  return callModuleRpc(
    context.context,
    'metering_resource_registry_get',
    { p_society_id: context.societyId },
    meteringResourceRegistrySchema,
    'Could not load the resource registry. Refresh and retry.',
  );
}

async function getLogs(context: Awaited<ReturnType<typeof getContext>>) {
  return callModuleRpc(
    context.context,
    'metering_resource_logs_get',
    { p_society_id: context.societyId },
    meteringResourceLogsSchema,
    'Could not load resource records. Refresh and retry.',
  );
}

export async function getMeteringResourceWorkspace() {
  const access = await getContext('metering:resources:read');
  const registry = await getRegistry(access);
  const logs = await getLogs(access);
  const isSeasonalViewer =
    registry.roles.includes('admin') ||
    registry.roles.includes('committee') ||
    registry.roles.includes('hk_supervisor');
  const seasonal = isSeasonalViewer
    ? await callModuleRpc(
        access.context,
        'metering_seasonal_get',
        { p_society_id: access.societyId },
        meteringSeasonalWorkspaceSchema,
        'Could not load seasonal checks. Refresh and retry.',
      )
    : {
        can_manage: false,
        templates: [],
        checks: [],
        findings: [],
      };
  return {
    ...registry,
    ...logs,
    ...seasonal,
  } satisfies MeteringResourceWorkspace;
}

export async function saveMeteringResource(input: unknown, requestId: string) {
  const access = await getContext('metering:resources:manage', true, requestId);
  const resource = parseModuleInput(meteringResourceInputSchema, input);
  const id = await callModuleRpc(
    access.context,
    'metering_resource_save',
    {
      p_society_id: access.societyId,
      p_resource_id: resource.resourceId,
      p_label: resource.label,
      p_site: resource.site,
      p_resource_kind: resource.resourceKind,
      p_source_kind: resource.sourceKind,
      p_unit: resource.unit,
      p_tank_capacity: resource.tankCapacity,
      p_threshold_kind: resource.thresholdKind,
      p_threshold_value: resource.thresholdValue,
      p_source_reference: resource.sourceReference,
      p_active: resource.active,
      p_expected_version: resource.expectedVersion,
      p_client_request_id: resource.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The resource was not saved. Check the source, unit and threshold.',
  );
  await sendNotificationPushesForRequest(requestId);
  return id;
}

export async function saveMeteringResourceAssignment(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('metering:resources:manage', true, requestId);
  const assignment = parseModuleInput(
    meteringResourceAssignmentInputSchema,
    input,
  );
  return callModuleRpc(
    access.context,
    'metering_resource_assignment_save',
    {
      p_society_id: access.societyId,
      p_resource_id: assignment.resourceId,
      p_assignee_id: assignment.assigneeId,
      p_scope_role: assignment.scopeRole,
      p_active: assignment.active,
      p_expected_version: assignment.expectedVersion,
      p_client_request_id: assignment.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The assignment was not saved. Choose an active guard or housekeeping supervisor.',
  );
}

export async function saveMeteringResourceLog(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('metering:resources:submit', true, requestId);
  const log = parseModuleInput(meteringResourceLogInputSchema, input);
  const id = await callModuleRpc(
    access.context,
    'metering_resource_log_save',
    {
      p_society_id: access.societyId,
      p_resource_id: log.resourceId,
      p_entry_kind: log.entryKind,
      p_measurement_mode: log.measurementMode,
      p_quantity: log.quantity,
      p_occurred_at: log.occurredAt,
      p_reference: log.reference,
      p_evidence_reference: log.evidenceReference,
      p_reset_reason: log.resetReason,
      p_source_reading_id: log.sourceReadingId,
      p_supplier_reference: log.supplierReference,
      p_supersedes_log_id: log.supersedesLogId,
      p_client_request_id: log.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The resource record was not saved. Use an assigned active source, a valid local time and required evidence.',
  );
  await sendNotificationPushesForRequest(requestId);
  return id;
}

export async function reviewMeteringResourceLog(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('metering:resources:manage', true, requestId);
  const review = parseModuleInput(meteringResourceReviewInputSchema, input);
  await callModuleRpc(
    access.context,
    'metering_resource_log_review',
    {
      p_society_id: access.societyId,
      p_log_id: review.logId,
      p_decision: review.decision,
      p_reason: review.reason,
      p_expected_version: review.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.null(),
    review.decision === 'confirm'
      ? 'The submission was not confirmed. Refresh and retry.'
      : 'The submission was not returned. Give a reason and refresh the latest version.',
  );
  await sendNotificationPushesForRequest(requestId);
}

const importInputSchema = z
  .object({
    csv: z.string(),
    previewedAt: z.iso.datetime({ offset: true }).optional(),
    clientRequestId: z.uuid().optional(),
  })
  .strict();

export async function previewMeteringResourceImport(input: unknown) {
  const parsed = parseModuleInput(importInputSchema, input);
  const access = await getContext('metering:resources:manage');
  const registry = await getRegistry(access);
  const logs = await getLogs(access);
  return {
    ...parseMeteringResourceCsv(parsed.csv, registry.resources, logs.logs),
    previewedAt: new Date().toISOString(),
  };
}

export async function confirmMeteringResourceImport(
  input: unknown,
  requestId: string,
) {
  const parsed = parseModuleInput(importInputSchema, input);
  if (!parsed.previewedAt || !parsed.clientRequestId) {
    throw new ValidationError({
      csv: 'Preview the current rows before confirming the import.',
    });
  }
  const access = await getContext('metering:resources:manage', true, requestId);
  const registry = await getRegistry(access);
  const logs = await getLogs(access);
  const preview = parseMeteringResourceCsv(
    parsed.csv,
    registry.resources,
    logs.logs,
  );
  const rows = requireValidMeteringResourceImport(preview);
  const result = await callModuleRpc(
    access.context,
    'metering_resource_import_confirm',
    {
      p_society_id: access.societyId,
      p_rows: rows.map((row) => ({
        resourceId: row.resourceId,
        entryKind: row.entryKind,
        measurementMode: row.measurementMode,
        quantity: row.quantity,
        unit: row.unit,
        occurredAt: row.occurredAt,
        reference: row.reference,
        evidenceReference: row.evidenceReference,
        resetReason: row.resetReason,
        supplierReference: row.supplierReference,
      })),
      p_previewed_at: parsed.previewedAt,
      p_client_request_id: parsed.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z
      .object({
        import_id: z.uuid(),
        committed_count: z.number().int().min(1).max(500),
      })
      .strict(),
    'The CSV was not saved. Live data changed or a row is no longer valid; refresh the preview. Nothing new was saved.',
  );
  await sendNotificationPushesForRequest(requestId);
  return result;
}

export async function saveMeteringSeasonalTemplate(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('metering:resources:manage', true, requestId);
  const template = parseModuleInput(meteringSeasonalTemplateInputSchema, input);
  return callModuleRpc(
    access.context,
    'metering_seasonal_template_save',
    {
      p_society_id: access.societyId,
      p_template_id: template.templateId,
      p_template_kind: template.templateKind,
      p_title: template.title,
      p_instructions: template.instructions,
      p_active: template.active,
      p_expected_version: template.expectedVersion,
      p_client_request_id: template.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The seasonal template was not saved. Refresh and retry.',
  );
}

export async function saveMeteringSeasonalCheck(
  input: unknown,
  requestId: string,
) {
  const access = await getContext('metering:resources:manage', true, requestId);
  const check = parseModuleInput(meteringSeasonalCheckInputSchema, input);
  return callModuleRpc(
    access.context,
    'metering_seasonal_check_save',
    {
      p_society_id: access.societyId,
      p_template_id: check.templateId,
      p_resource_id: check.resourceId,
      p_assignee_id: check.assigneeId,
      p_due_date: check.dueDate,
      p_linked_duty_occurrence_id: check.linkedDutyOccurrenceId,
      p_linked_repair_id: check.linkedRepairId,
      p_client_request_id: check.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The seasonal check was not assigned. Choose an active template, assignee and due date.',
  );
}

export async function submitMeteringFinding(input: unknown, requestId: string) {
  const access = await getContext('metering:resources:submit', true, requestId);
  const finding = parseModuleInput(meteringFindingSubmitInputSchema, input);
  return callModuleRpc(
    access.context,
    'metering_finding_submit',
    {
      p_society_id: access.societyId,
      p_check_id: finding.checkId,
      p_result: finding.result,
      p_note: finding.note,
      p_evidence_reference: finding.evidenceReference,
      p_client_request_id: finding.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The finding was not submitted. Choose your current check and add the evidence.',
  );
}

export async function reviewMeteringFinding(input: unknown, requestId: string) {
  const access = await getContext('metering:resources:manage', true, requestId);
  const review = parseModuleInput(meteringFindingReviewInputSchema, input);
  await callModuleRpc(
    access.context,
    'metering_finding_review',
    {
      p_society_id: access.societyId,
      p_finding_id: review.findingId,
      p_decision: review.decision,
      p_reason: review.reason,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The finding was not reviewed. Refresh the latest submission and retry.',
  );
}
