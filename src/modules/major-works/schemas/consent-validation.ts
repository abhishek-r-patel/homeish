// Validate P50 consent, archive and milestone workflows.
import { z } from 'zod';
import { timestamp, optionalText, money } from './validation-primitives';
import { MAJOR_WORKS_STATUSES } from './project-validation';

export const majorWorksConsentMethodInputSchema = z
  .object({
    method: z.enum(['poll', 'admin_recorded']),
    confirmed: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const majorWorksConsentRecordInputSchema = z
  .object({
    proposalId: z.uuid(),
    unitId: z.uuid(),
    status: z.enum(['consents', 'does_not_consent']),
    signedFormPath: optionalText(500),
    expectedVersion: z.number().int().positive(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const majorWorksConsentPollInputSchema = z
  .object({
    proposalId: z.uuid(),
    confirmed: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const majorWorksConsentViewSchema = z
  .object({
    method: z.enum(['poll', 'admin_recorded']),
    poll_id: z.uuid().nullable(),
    poll_applied_at: timestamp.nullable(),
    records: z.array(
      z
        .object({
          unit_id: z.uuid(),
          unit_number: z.string(),
          status: z.enum(['pending', 'consents', 'does_not_consent']),
          method: z.enum(['poll', 'admin']).nullable(),
          recorded_on: z.iso.date().nullable(),
          version: z.number().int().positive(),
          has_signed_form: z.boolean(),
          signed_form_path: z.string().nullable(),
          signed_form_url: z.url().nullable().optional(),
        })
        .strict(),
    ),
    indicative_poll_answers: z.array(
      z
        .object({
          unit_id: z.uuid(),
          label: z.enum(['I consent', 'I do not consent']),
        })
        .strict(),
    ),
  })
  .strict();
export const majorWorksMyConsentsSchema = z
  .object({
    consents: z.array(
      z
        .object({
          proposal_id: z.uuid(),
          developer_name: z.string(),
          unit_id: z.uuid(),
          unit_number: z.string(),
          status: z.enum(['pending', 'consents', 'does_not_consent']),
          method: z.enum(['poll', 'admin']).nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export const majorWorksMilestoneInputSchema = z
  .object({
    milestoneId: z.uuid().nullable(),
    proposalId: z.uuid(),
    title: z.string().trim().min(1).max(120),
    plannedOn: z
      .string()
      .trim()
      .transform((value) => value || null)
      .pipe(z.iso.date().nullable()),
    actualOn: z
      .string()
      .trim()
      .transform((value) => value || null)
      .pipe(z.iso.date().nullable()),
    status: z.enum(['todo', 'done', 'not_needed']),
    note: optionalText(500),
    position: z.coerce.number().int().min(1).max(100),
    expectedUpdatedAt: timestamp.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.milestoneId === null) !== (value.expectedUpdatedAt === null)) {
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the milestone before editing.',
      });
    }
  });
export const majorWorksMilestonesSchema = z
  .object({
    can_manage: z.boolean(),
    milestones: z.array(
      z
        .object({
          id: z.uuid(),
          proposal_id: z.uuid(),
          title: z.string(),
          planned_on: z.iso.date().nullable(),
          actual_on: z.iso.date().nullable(),
          status: z.enum(['todo', 'done', 'not_needed']),
          note: z.string().nullable(),
          position: z.number().int(),
          updated_at: timestamp,
        })
        .strict(),
    ),
  })
  .strict();

export const majorWorksSummarySchema = z
  .object({
    projects: z.array(
      z
        .object({
          id: z.uuid(),
          title: z.string(),
          status: z.enum(MAJOR_WORKS_STATUSES),
          progress_percent: z.number().int().min(0).max(100),
          planned_end_on: z.iso.date().nullable(),
          budget_paise: money,
          spend_paise: money.nullable(),
          delayed: z.boolean(),
        })
        .strict(),
    ),
    overdue_audits: z.boolean(),
    proposals_by_stage: z.array(
      z
        .object({
          stage: z.enum([
            'received',
            'under_review',
            'shortlisted',
            'selected',
            'rejected',
            'withdrawn',
          ]),
          count: z.number().int().nonnegative(),
        })
        .strict(),
    ),
  })
  .strict();
export type MajorWorksConsentView = z.infer<typeof majorWorksConsentViewSchema>;
export type MajorWorksMilestones = z.infer<typeof majorWorksMilestonesSchema>;
