// Read and update Core Duty records through permission-checked database functions.
import 'server-only';
import { z } from 'zod';
import { AppError } from '../errors';
import { callModuleRpc } from '../db/validated-rpc';
import type { RequestContext } from '../tenancy/request-context';
import {
  dutyExceptionResultSchema,
  dutyGenerationResultSchema,
  dutyInspectionRecheckSchema,
  dutyOccurrenceResultSchema,
  dutySourcePreviewSchema,
  dutySourceRuleResultSchema,
  dutyDetailSchema,
  dutyQueueItemSchema,
  dutySummaryRowSchema,
  dutyPeopleSchema,
  dutySchedulePreviewSchema,
  dutySeriesResultSchema,
  dutySettingsSchema,
} from './schemas';
import type {
  DutyChangeInput,
  DutyExceptionInput,
  DutySeriesInput,
  DutySourceRuleInput,
} from './schemas';

export type DutySettingsInput = {
  enabled: boolean;
  workweek: number[];
  dueTime: string;
  sharedProofView: boolean;
  expectedVersion: number;
  clientRequestId: string;
};

function societyId(context: RequestContext): string {
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return context.societyId;
}

export function readDutySettings(context: RequestContext) {
  return callModuleRpc(
    context,
    'duties_settings_get',
    { p_society_id: societyId(context) },
    dutySettingsSchema,
    'Could not load Duties settings. Refresh and retry.',
  );
}

export function saveDutySettings(
  context: RequestContext,
  input: DutySettingsInput,
) {
  return callModuleRpc(
    context,
    'duties_settings_save',
    {
      p_society_id: societyId(context),
      p_enabled: input.enabled,
      p_workweek: input.workweek,
      p_due_time: input.dueTime,
      p_shared_proof_view: input.sharedProofView,
      p_expected_version: input.expectedVersion,
      p_request_id: input.clientRequestId,
    },
    dutySettingsSchema,
    'Check the Duties settings and retry.',
  );
}

export function readDutyPeople(context: RequestContext) {
  return callModuleRpc(
    context,
    'duties_people',
    { p_society_id: societyId(context) },
    dutyPeopleSchema,
    'Could not load eligible Duty workers. Refresh and retry.',
  );
}

export function previewDutySchedule(
  context: RequestContext,
  schedule: DutySeriesInput['schedule'],
) {
  return callModuleRpc(
    context,
    'duties_preview',
    { p_society_id: societyId(context), p_schedule: schedule },
    dutySchedulePreviewSchema,
    'Could not preview Duty dates. Check the schedule and retry.',
  );
}

export function saveDutySeries(
  context: RequestContext,
  input: DutySeriesInput,
) {
  return callModuleRpc(
    context,
    'duties_series_save',
    {
      p_society_id: societyId(context),
      p_values: {
        id: input.id ?? null,
        title: input.title,
        location: input.location,
        instructions: input.instructions,
        schedule: input.schedule,
        worker: input.worker,
        backup: input.backup,
        reviewerMembershipId: input.reviewerMembershipId,
        coverMode: input.coverMode,
        proofRule: input.proofRule,
        reviewMode: input.reviewMode,
      },
      p_expected_revision: input.expectedRevision,
      p_request_id: input.clientRequestId,
    },
    dutySeriesResultSchema,
    'Check the Duty details and retry.',
  );
}

export function saveDutyException(
  context: RequestContext,
  input: DutyExceptionInput,
) {
  return callModuleRpc(
    context,
    'duties_exception_save',
    {
      p_society_id: societyId(context),
      p_kind: input.kind,
      p_start_date: input.startDate,
      p_end_date: input.endDate,
      p_worker_kind: input.worker?.kind ?? null,
      p_worker_id: input.worker?.id ?? null,
      p_series_id: input.seriesId,
      p_label: input.label,
      p_request_id: input.clientRequestId,
    },
    dutyExceptionResultSchema,
    'Check the calendar exception and retry.',
  );
}

export function generateDutySchedule(context: RequestContext) {
  return callModuleRpc(
    context,
    'duties_generate',
    { p_society_id: societyId(context), p_batch_limit: 10 },
    dutyGenerationResultSchema,
    'Could not refresh Duties. Retry Check now and review pending work.',
  );
}

export function changeDutyOccurrence(
  context: RequestContext,
  input: DutyChangeInput,
) {
  return callModuleRpc(
    context,
    'duties_change',
    {
      p_society_id: societyId(context),
      p_occurrence_id: input.occurrenceId,
      p_action: input.action,
      p_note: input.note,
      p_review_on: input.reviewOn,
      p_worker_membership_id:
        input.worker?.kind === 'membership' ? input.worker.id : null,
      p_worker_roster_id:
        input.worker?.kind === 'roster' ? input.worker.id : null,
      p_expected_revision: input.expectedRevision,
      p_request_id: input.clientRequestId,
      p_independence_confirmed: input.independenceConfirmed,
    },
    dutyOccurrenceResultSchema,
    'The Duty could not be changed. Check its state and retry.',
  );
}

export function refreshDutyCover(context: RequestContext) {
  return callModuleRpc(
    context,
    'duties_cover_refresh',
    { p_society_id: societyId(context) },
    z
      .object({
        changed: z.number().int().min(0),
        held: z.number().int().min(0),
      })
      .strict(),
    'Could not refresh Duty cover. Review assignments and retry.',
  );
}

export function previewDutySource(
  context: RequestContext,
  input: {
    sourceKind: DutySourceRuleInput['sourceKind'];
    includeExisting: boolean;
    baselineAt: string;
  },
) {
  return callModuleRpc(
    context,
    'duties_source_preview',
    {
      p_society_id: societyId(context),
      p_source_kind: input.sourceKind,
      p_include_existing: input.includeExisting,
      p_baseline_at: input.baselineAt,
    },
    dutySourcePreviewSchema,
    'Could not preview Duty source matches. Refresh and retry.',
  );
}

export function saveDutySourceRule(
  context: RequestContext,
  input: DutySourceRuleInput,
) {
  return callModuleRpc(
    context,
    'duties_source_rule_save',
    {
      p_society_id: societyId(context),
      p_source_kind: input.sourceKind,
      p_enabled: input.enabled,
      p_include_existing: input.includeExisting,
      p_lead_days: input.leadDays,
      p_deadline_days: input.deadlineDays,
      p_working_days: input.workingDays,
      p_worker_kind: input.worker.kind,
      p_worker_id: input.worker.id,
      p_backup_kind: input.backup?.kind ?? null,
      p_backup_id: input.backup?.id ?? null,
      p_reviewer_membership_id: input.reviewerMembershipId,
      p_cover_mode: input.coverMode,
      p_proof_rule: input.proofRule,
      p_review_mode: input.reviewMode,
      p_expected_version: input.expectedVersion,
      p_request_id: input.clientRequestId,
    },
    dutySourceRuleResultSchema,
    'Check the Duty source settings and retry.',
  );
}

export function reconcileDutySource(
  context: RequestContext,
  sourceKind: DutySourceRuleInput['sourceKind'],
) {
  return callModuleRpc(
    context,
    'duties_source_reconcile',
    { p_society_id: societyId(context), p_source_kind: sourceKind },
    z
      .object({
        created: z.number().int().min(0),
        held: z.number().int().min(0),
        enabled: z.boolean(),
      })
      .strict(),
    'Could not reconcile the Duty source. Review the error and retry.',
  );
}

export function readDutySourceRules(context: RequestContext) {
  return callModuleRpc(
    context,
    'duties_source_rules_get',
    { p_society_id: societyId(context) },
    z
      .array(
        z.object({
          source_kind: z.enum(['inspection', 'contract', 'inventory']),
          enabled: z.boolean(),
          include_existing: z.boolean(),
          lead_days: z.number().int(),
          deadline_days: z.number().int(),
          working_days: z.number().int(),
          worker: z.object({
            kind: z.enum(['membership', 'roster']),
            id: z.string().uuid(),
          }),
          backup: z
            .object({
              kind: z.enum(['membership', 'roster']),
              id: z.string().uuid(),
            })
            .nullable(),
          reviewer_membership_id: z.string().uuid().nullable(),
          cover_mode: z.enum(['manual', 'automatic']),
          proof_rule: z.enum(['none', 'optional', 'required']),
          review_mode: z.enum(['review', 'simple']),
          version: z.number().int(),
        }),
      )
      .transform((rows) =>
        rows.map((row) => ({
          sourceKind: row.source_kind,
          enabled: row.enabled,
          includeExisting: row.include_existing,
          leadDays: row.lead_days,
          deadlineDays: row.deadline_days,
          workingDays: row.working_days,
          worker: row.worker,
          backup: row.backup,
          reviewerMembershipId: row.reviewer_membership_id,
          coverMode: row.cover_mode,
          proofRule: row.proof_rule,
          reviewMode: row.review_mode,
          expectedVersion: row.version,
        })),
      ),
    'Could not load Duty connections.',
  );
}

export function readDutyQueue(
  context: RequestContext,
  queue:
    'today' | 'upcoming' | 'review' | 'exceptions' | 'history' | 'my_shift',
  from: string,
  through: string,
  limit = 100,
) {
  return callModuleRpc(
    context,
    'duties_list',
    {
      p_society_id: societyId(context),
      p_queue: queue,
      p_from: from,
      p_through: through,
      p_limit: limit,
    },
    z.array(dutyQueueItemSchema),
    'Could not load Duties. Refresh and retry.',
  );
}

export function readDutyDetail(context: RequestContext, occurrenceId: string) {
  return callModuleRpc(
    context,
    'duties_detail',
    {
      p_society_id: societyId(context),
      p_occurrence_id: occurrenceId,
    },
    dutyDetailSchema,
    'Could not load this Duty. Refresh and retry.',
  );
}

export function readDutyInspectionRechecks(context: RequestContext) {
  return callModuleRpc(
    context,
    'duties_inspection_rechecks',
    { p_society_id: societyId(context) },
    z.array(dutyInspectionRecheckSchema),
    'Could not load inspection rechecks.',
  );
}

export function readDutySummary(
  context: RequestContext,
  from: string,
  through: string,
) {
  return callModuleRpc(
    context,
    'duties_summary',
    { p_society_id: societyId(context), p_from: from, p_through: through },
    z.array(dutySummaryRowSchema),
    'Could not load the Duties summary.',
  );
}

export function exportDutySummary(
  context: RequestContext,
  from: string,
  through: string,
) {
  return callModuleRpc(
    context,
    'duties_export_rows',
    {
      p_society_id: societyId(context),
      p_from: from,
      p_through: through,
      p_request_id: context.requestId,
    },
    z.array(dutySummaryRowSchema),
    'Could not export the Duties summary.',
  );
}
