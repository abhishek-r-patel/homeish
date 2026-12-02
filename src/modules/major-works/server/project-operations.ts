// Read and save P50 projects, statuses, budgets and spend tags.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { contextFor } from './operation-context';
import {
  majorWorksBudgetInputSchema,
  majorWorksProjectInputSchema,
  majorWorksProjectStatusInputSchema,
  majorWorksSpendTagInputSchema,
  majorWorksSpendTagRemoveInputSchema,
} from '@/modules/major-works/schemas/project-validation';
import {
  majorWorksAdminListSchema,
  majorWorksResidentListSchema,
} from '@/modules/major-works/schemas/summary-validation';

export async function listMajorWorksProjects() {
  const { context, societyId } = await contextFor('admin_read');
  return callModuleRpc(
    context,
    'major_works_projects_list',
    { p_society_id: societyId },
    majorWorksAdminListSchema,
    'Could not load repair projects.',
  );
}

export async function listResidentMajorWorksProjects() {
  const { context, societyId } = await contextFor('resident_read');
  return callModuleRpc(
    context,
    'major_works_resident_projects_get',
    { p_society_id: societyId },
    majorWorksResidentListSchema,
    'Could not load repair projects.',
  );
}

export async function saveMajorWorksProject(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksProjectInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_project_save',
    {
      p_society_id: societyId,
      p_project_id: value.projectId,
      p_title: value.title,
      p_location: value.location,
      p_category: value.category,
      p_priority: value.priority,
      p_estimate_paise: value.estimateRupees,
      p_planned_start_on: value.plannedStartOn,
      p_planned_end_on: value.plannedEndOn,
      p_actual_start_on: value.actualStartOn,
      p_actual_end_on: value.actualEndOn,
      p_progress_percent: value.progressPercent,
      p_notes: value.notes,
      p_forecast_item_id: value.forecastItemId,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the project name, dates, estimate, priority and progress.',
  );
}

export async function setMajorWorksProjectStatus(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksProjectStatusInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_project_status_set',
    {
      p_society_id: societyId,
      p_project_id: value.projectId,
      p_status: value.status,
      p_reason: value.reason,
      p_approval_body: value.approvalBody,
      p_approval_date: value.approvalDate,
      p_meeting_resolution_id: value.meetingResolutionId,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Check the allowed status, reason and recorded approval.',
  );
}

export async function setMajorWorksProjectBudget(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksBudgetInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_project_budget_set',
    {
      p_society_id: societyId,
      p_project_id: value.projectId,
      p_source: value.source,
      p_typed_budget_paise: value.typedBudgetRupees,
      p_fund_work_id: value.fundWorkId,
      p_expected_updated_at: value.expectedUpdatedAt,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose a valid typed or sanctioned-work budget.',
  );
}

export async function addMajorWorksSpendTag(input: unknown, requestId: string) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksSpendTagInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_spend_tag_save',
    {
      p_society_id: societyId,
      p_project_id: value.projectId,
      p_entry_id: value.entryId,
      p_amount_paise: value.amountRupees,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose a posted Accounts expense and an available tag amount.',
  );
}

export async function removeMajorWorksSpendTag(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksSpendTagRemoveInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_spend_tag_remove',
    {
      p_society_id: societyId,
      p_tag_id: value.tagId,
      p_reason: value.reason,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Give a reason and refresh if the spend tag changed.',
  );
}
