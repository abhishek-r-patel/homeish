// Validate P50 project summaries and role-specific list read models.
import { z } from 'zod';
import { EXPENSE_REPAIR_FORECAST_CATEGORIES } from '@/modules/expense/schemas/repair-forecast-validation';
import { money, timestamp } from './validation-primitives';
import {
  MAJOR_WORKS_PRIORITIES,
  MAJOR_WORKS_STATUSES,
} from './project-validation';
import { majorWorksSummarySchema } from './consent-validation';

export const majorWorksProposalArchiveInputSchema = z
  .object({
    proposalId: z.uuid(),
    expectedUpdatedAt: timestamp,
    clientRequestId: z.uuid(),
  })
  .strict();

const projectSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    location: z.string(),
    category: z.enum(EXPENSE_REPAIR_FORECAST_CATEGORIES),
    priority: z.enum(MAJOR_WORKS_PRIORITIES),
    estimate_paise: money,
    planned_start_on: z.iso.date().nullable(),
    planned_end_on: z.iso.date().nullable(),
    actual_start_on: z.iso.date().nullable(),
    actual_end_on: z.iso.date().nullable(),
    progress_percent: z.number().int().min(0).max(100),
    notes: z.string().nullable(),
    forecast_item_id: z.uuid().nullable(),
    status: z.enum(MAJOR_WORKS_STATUSES),
    status_reason: z.string().nullable(),
    resume_status: z.enum(['quoting', 'approved', 'in_progress']).nullable(),
    approval_body: z.enum(['committee', 'general_body', 'other']).nullable(),
    approval_date: z.iso.date().nullable(),
    approval_meeting_resolution_id: z.uuid().nullable(),
    budget_source: z.enum(['typed', 'sanctioned_work']),
    typed_budget_paise: money,
    linked_budget_paise: money.nullable(),
    fund_work_id: z.uuid().nullable(),
    budget_paise: money,
    spend_paise: money.nullable(),
    spend_tags: z.array(
      z
        .object({
          id: z.uuid(),
          entry_id: z.uuid(),
          entry_date: z.iso.date(),
          counterparty: z.string(),
          amount_paise: money,
          removed_at: timestamp.nullable(),
          removal_reason: z.string().nullable(),
        })
        .strict(),
    ),
    updated_at: timestamp,
  })
  .strict();

export const majorWorksAdminListSchema = z
  .object({
    can_manage: z.boolean(),
    expense_enabled: z.boolean(),
    meeting_enabled: z.boolean(),
    projects: z.array(projectSchema),
    forecast_items: z.array(
      z
        .object({
          id: z.uuid(),
          name: z.string(),
          category: z.enum(EXPENSE_REPAIR_FORECAST_CATEGORIES),
          estimate_paise: money,
        })
        .strict(),
    ),
    sanctioned_works: z.array(
      z
        .object({
          id: z.uuid(),
          title: z.string(),
          amount_paise: money,
        })
        .strict(),
    ),
    expense_entries: z.array(
      z
        .object({
          id: z.uuid(),
          entry_date: z.iso.date(),
          counterparty: z.string(),
          amount_paise: money,
          remaining_paise: money,
        })
        .strict(),
    ),
    meeting_resolutions: z.array(
      z
        .object({
          id: z.uuid(),
          title: z.string(),
          passed_on: z.iso.date(),
        })
        .strict(),
    ),
  })
  .strict();

export const majorWorksResidentListSchema = z
  .object({
    projects: z.array(
      z
        .object({
          id: z.uuid(),
          title: z.string(),
          location: z.string(),
          status: z.enum(MAJOR_WORKS_STATUSES),
          progress_percent: z.number().int().min(0).max(100),
          planned_start_on: z.iso.date().nullable(),
          planned_end_on: z.iso.date().nullable(),
        })
        .strict(),
    ),
  })
  .strict();

export type MajorWorksAdminList = z.infer<typeof majorWorksAdminListSchema>;
export type MajorWorksProject = z.infer<typeof projectSchema>;
export type MajorWorksSummary = z.infer<typeof majorWorksSummarySchema>;
