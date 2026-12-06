// Validate P50 structural audit inputs and read models.
import { z } from 'zod';
import { timestamp, optionalText } from './validation-primitives';

export const MAJOR_WORKS_AUDIT_RATINGS = [
  'fine',
  'minor_repairs',
  'major_repairs',
  'unsafe',
] as const;
export const MAJOR_WORKS_AUDIT_REPAIR_STATUSES = [
  'not_needed',
  'pending',
  'in_progress',
  'done',
] as const;
export const majorWorksAuditInputSchema = z
  .object({
    auditId: z.uuid().nullable(),
    auditOn: z.iso.date(),
    auditorName: z.string().trim().min(1).max(120),
    findings: z.string().trim().min(1).max(2000),
    rating: z.enum(MAJOR_WORKS_AUDIT_RATINGS),
    reportPath: optionalText(500),
    repairStatus: z.enum(MAJOR_WORKS_AUDIT_REPAIR_STATUSES),
    nextDueOn: z.iso.date(),
    projectIds: z.array(z.uuid()).max(100),
    expectedUpdatedAt: timestamp.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.auditId === null) !== (value.expectedUpdatedAt === null)) {
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the structural audit before editing.',
      });
    }
    if (value.nextDueOn < value.auditOn) {
      context.addIssue({
        code: 'custom',
        path: ['nextDueOn'],
        message: 'The next due date cannot be before the audit date.',
      });
    }
    if (new Set(value.projectIds).size !== value.projectIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['projectIds'],
        message: 'Choose each linked project once.',
      });
    }
  });
export const majorWorksAuditVoidInputSchema = z
  .object({
    auditId: z.uuid(),
    reason: z.string().trim().min(5).max(500),
    expectedUpdatedAt: timestamp,
    clientRequestId: z.uuid(),
  })
  .strict();

export const majorWorksAuditsSchema = z
  .object({
    can_manage: z.boolean(),
    audits: z.array(
      z
        .object({
          id: z.uuid(),
          audit_on: z.iso.date(),
          auditor_name: z.string(),
          findings: z.string(),
          rating: z.enum(MAJOR_WORKS_AUDIT_RATINGS),
          report_path: z.string().nullable(),
          report_url: z.url().nullable().optional(),
          repair_status: z.enum(MAJOR_WORKS_AUDIT_REPAIR_STATUSES),
          next_due_on: z.iso.date(),
          reminder_due_sent_at: timestamp.nullable(),
          reminder_overdue_sent_at: timestamp.nullable(),
          voided_at: timestamp.nullable(),
          void_reason: z.string().nullable(),
          updated_at: timestamp,
          projects: z.array(
            z.object({ id: z.uuid(), title: z.string() }).strict(),
          ),
        })
        .strict(),
    ),
    projects: z.array(z.object({ id: z.uuid(), title: z.string() }).strict()),
  })
  .strict();

export type MajorWorksAudits = z.infer<typeof majorWorksAuditsSchema>;
