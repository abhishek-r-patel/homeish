// Validate private certificate applications, permit decisions and outcome records.
import { z } from 'zod';
import { FILE_CONTENT_TYPES, MAX_FILE_BYTES } from '@/core/files/constraints';

const timestamp = z.iso.datetime({ offset: true });
const version = z.number().int().min(1).max(2_147_483_647);
const nullableUuid = z.uuid().nullable();
export const applicationEvidencePathSchema = z
  .string()
  .max(500)
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/applications\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f-]+\.(pdf|jpg|png)$/,
  );

export const certificatePurposeSchema = z.enum([
  'residence',
  'address',
  'sale',
  'lease',
  'property',
  'bank_address',
  'status',
  'clearance',
  'parking',
  'renovation',
  'other',
]);
export const applicationApplicantSchema = z.enum([
  'owner',
  'tenant',
  'resident',
]);
export const applicationStatusSchema = z.enum([
  'submitted',
  'needs_information',
  'refused',
  'review_requested',
  'reopened',
  'approved',
  'issued',
  'withdrawn',
  'closed',
]);
export const applicationRuleInputSchema = z
  .object({
    purpose: certificatePurposeSchema,
    eligibleApplicants: z.array(applicationApplicantSchema).min(1).max(3),
    evidenceChecklist: z
      .array(z.string().trim().min(1).max(200))
      .max(20)
      .default([]),
    expiresInDays: z.number().int().min(1).max(3650).nullable(),
    active: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (value) =>
      value.purpose !== 'other' ||
      value.evidenceChecklist.length > 0 ||
      !value.active,
    {
      path: ['evidenceChecklist'],
      message: 'Add a specific evidence checklist for Other.',
    },
  );
export const applicationSubmitInputSchema = z
  .object({
    applicationId: nullableUuid,
    occupancyId: z.uuid(),
    purpose: certificatePurposeSchema,
    explanation: z.string().trim().min(1).max(1000).nullable(),
    references: z.string().trim().max(1000).nullable(),
    files: z.array(applicationEvidencePathSchema).max(5),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (value) =>
      (value.applicationId === null) === (value.expectedVersion === null),
    {
      path: ['expectedVersion'],
      message: 'Enter the current application version.',
    },
  )
  .refine((value) => value.purpose !== 'other' || Boolean(value.explanation), {
    path: ['explanation'],
    message: 'Explain why Other is needed.',
  });
export const applicationDecisionInputSchema = z
  .object({
    applicationId: z.uuid(),
    expectedVersion: version,
    decision: z.enum(['needs_information', 'refused', 'approved', 'closed']),
    reason: z.string().trim().min(1).max(1000).nullable(),
  })
  .strict()
  .refine(
    (value) =>
      value.decision === 'approved' ||
      (value.reason !== null && value.reason.length > 0),
    { path: ['reason'], message: 'Add a reason for this decision.' },
  );
export const applicationReviewInputSchema = z
  .object({
    applicationId: z.uuid(),
    expectedVersion: version,
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();
export const applicationReviewDecisionInputSchema = z
  .object({
    applicationId: z.uuid(),
    expectedVersion: version,
    decision: z.enum(['reopened', 'upheld']),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();
export const applicationWithdrawInputSchema = z
  .object({
    applicationId: z.uuid(),
    expectedVersion: version,
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export const applicationUploadInputSchema = z
  .object({
    occupancyId: z.uuid(),
    contentType: z.enum(FILE_CONTENT_TYPES),
    sizeBytes: z.number().int().min(1).max(MAX_FILE_BYTES),
  })
  .strict();
export const applicationIssueInputSchema = z
  .object({
    applicationId: z.uuid(),
    expectedVersion: version,
    signatoryDesignation: z.string().trim().min(1).max(200),
    clientRequestId: z.uuid(),
  })
  .strict();
export const applicationRevokeInputSchema = z
  .object({
    applicationId: z.uuid(),
    certificateId: z.uuid(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export const applicationFileSchema = z
  .object({
    id: z.uuid(),
    path: applicationEvidencePathSchema,
    content_type: z.enum(FILE_CONTENT_TYPES),
    size_bytes: z.number().int().min(1).max(MAX_FILE_BYTES),
    created_at: timestamp,
  })
  .strict();
export const applicationCertificateSchema = z
  .object({
    id: z.uuid(),
    number: z.string(),
    path: z.string().max(500),
    issued_at: timestamp,
    expires_on: z.iso.date().nullable(),
    revoked_at: timestamp.nullable(),
    superseded_by: nullableUuid,
  })
  .strict();
export const applicationRuleSchema = z
  .object({
    id: z.uuid(),
    purpose: certificatePurposeSchema,
    eligible_applicants: z.array(applicationApplicantSchema),
    evidence_checklist: z.array(z.string().min(1).max(200)),
    expires_in_days: z.number().int().min(1).max(3650).nullable(),
    active: z.boolean(),
    rule_version: version,
  })
  .strict();
export const applicationSchema = z
  .object({
    id: z.uuid(),
    occupancy_id: z.uuid(),
    unit_id: z.uuid(),
    unit_number: z.string(),
    applicant_name: z.string(),
    purpose: certificatePurposeSchema,
    explanation: z.string().max(1000).nullable(),
    references: z.string().max(1000).nullable(),
    status: applicationStatusSchema,
    reason: z.string().max(1000).nullable(),
    policy_snapshot: z.object({
      rule_id: z.uuid(),
      rule_version: version,
      eligible_applicants: z.array(applicationApplicantSchema),
      evidence_checklist: z.array(z.string()),
      expires_in_days: z.number().int().positive().nullable(),
    }),
    submission_version: version,
    version,
    created_at: timestamp,
    updated_at: timestamp,
    can_edit: z.boolean(),
    files: z.array(applicationFileSchema),
    certificates: z.array(applicationCertificateSchema),
    events: z.array(
      z
        .object({
          id: z.uuid(),
          action: z.string(),
          version,
          reason: z.string().nullable(),
          created_at: timestamp,
        })
        .strict(),
    ),
  })
  .strict();
export const applicationWorkspaceSchema = z
  .object({
    today: z.iso.date(),
    can_manage: z.boolean(),
    can_apply: z.boolean(),
    can_write: z.boolean(),
    occupancies: z.array(
      z
        .object({
          id: z.uuid(),
          unit_id: z.uuid(),
          unit_number: z.string(),
          applicant_type: applicationApplicantSchema,
        })
        .strict(),
    ),
    rules: z.array(applicationRuleSchema),
    applications: z.array(applicationSchema),
  })
  .strict();
export const applicationPreparationSchema = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('prepared'),
      application_id: z.uuid(),
      path: z
        .string()
        .max(500)
        .regex(
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/tenancy-certificates\/[0-9a-f-]+\.pdf$/,
        ),
      purpose: certificatePurposeSchema,
      issuer_name: z.string().min(1).max(200),
      issuer_designation: z.string().min(1).max(200),
      as_of_date: z.iso.date(),
      expires_on: z.iso.date().nullable(),
      expected_version: version,
      policy_snapshot: applicationSchema.shape.policy_snapshot,
      unit: z
        .object({
          unit_id: z.uuid(),
          number: z.string(),
          society_name: z.string(),
        })
        .strict(),
      applicant: z
        .object({ membership_id: z.uuid(), name: z.string() })
        .strict(),
      dues: z
        .object({
          status: z.enum(['cleared', 'owed', 'not_checked']),
          checked_at: timestamp.nullable(),
          total_paise: z
            .string()
            .regex(/^-?\d+$/)
            .nullable(),
        })
        .nullable(),
      prepared_at: timestamp,
    })
    .strict(),
  z.object({ status: z.literal('issued'), certificate_id: z.uuid() }).strict(),
]);

export type CertificateApplication = z.infer<typeof applicationSchema>;
export type CertificateApplicationWorkspace = z.infer<
  typeof applicationWorkspaceSchema
>;
export type CertificateApplicationPreparation = z.infer<
  typeof applicationPreparationSchema
>;
