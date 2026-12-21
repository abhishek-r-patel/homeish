// Run private application, issue and review operations with current authority.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '@/core/db/validated-rpc';
import { AppError, createRequestId } from '@/core/errors';
import { authorizeRequest } from '@/core/permissions/authorize';
import { enforceRateLimit } from '@/core/rate-limit';
import { buildRequestContext } from '@/core/tenancy/request-context';
import {
  applicationDecisionInputSchema,
  applicationIssueInputSchema,
  applicationPreparationSchema,
  applicationReviewDecisionInputSchema,
  applicationReviewInputSchema,
  applicationRevokeInputSchema,
  applicationRuleInputSchema,
  applicationSubmitInputSchema,
  applicationUploadInputSchema,
  applicationWithdrawInputSchema,
  applicationWorkspaceSchema,
  applicationEvidencePathSchema,
} from '@/modules/tenancy/schemas/transfers/application-validation';
import { storePreparedTenancyApplicationCertificate } from './files';

async function applicationContext(
  permission: 'tenancy:list' | 'tenancy:applications:own' | 'tenancy:manage',
  write: boolean,
  requestId?: string,
) {
  const context = await buildRequestContext(requestId ?? createRequestId());
  authorizeRequest(context, { moduleKey: 'tenancy', permission, write });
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

export async function getTenancyApplicationWorkspace() {
  const { context, societyId } = await applicationContext(
    'tenancy:list',
    false,
  );
  return callModuleRpc(
    context,
    'tenancy_applications_workspace',
    { p_society_id: societyId },
    applicationWorkspaceSchema,
    'Could not load private certificate applications.',
  );
}

export async function saveTenancyApplicationRule(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await applicationContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const value = parseModuleInput(applicationRuleInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_application_rule_save',
    {
      p_society_id: societyId,
      p_purpose: value.purpose,
      p_eligible_applicants: value.eligibleApplicants,
      p_evidence_checklist: value.evidenceChecklist,
      p_expires_in_days: value.expiresInDays,
      p_active: value.active,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The application rule was not saved.',
  );
}

export async function submitTenancyApplication(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await applicationContext(
    'tenancy:applications:own',
    true,
    requestId,
  );
  const value = parseModuleInput(applicationSubmitInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_application_submit',
    {
      p_society_id: societyId,
      p_application_id: value.applicationId,
      p_occupancy_id: value.occupancyId,
      p_purpose: value.purpose,
      p_explanation: value.explanation,
      p_references: value.references,
      p_paths: value.files,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The private application was not submitted. Refresh the occupancy and evidence.',
  );
}

export async function prepareTenancyApplicationUpload(
  context: Awaited<ReturnType<typeof applicationContext>>['context'],
  input: unknown,
) {
  authorizeRequest(context, {
    moduleKey: 'tenancy',
    permission: 'tenancy:applications:own',
    write: true,
  });
  const value = parseModuleInput(applicationUploadInputSchema, input);
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return callModuleRpc(
    context,
    'tenancy_application_upload_path',
    {
      p_society_id: context.societyId,
      p_occupancy_id: value.occupancyId,
      p_content_type: value.contentType,
      p_size_bytes: value.sizeBytes,
    },
    applicationEvidencePathSchema,
    'The private application upload is unavailable.',
  );
}

export async function decideTenancyApplication(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await applicationContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const value = parseModuleInput(applicationDecisionInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_application_decide',
    {
      p_society_id: societyId,
      p_application_id: value.applicationId,
      p_expected_version: value.expectedVersion,
      p_decision: value.decision,
      p_reason: value.reason,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The application decision was not saved.',
  );
}

export async function requestTenancyApplicationReview(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await applicationContext(
    'tenancy:applications:own',
    true,
    requestId,
  );
  const value = parseModuleInput(applicationReviewInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_application_review',
    {
      p_society_id: societyId,
      p_application_id: value.applicationId,
      p_expected_version: value.expectedVersion,
      p_action: 'request',
      p_reason: value.reason,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The refusal review was not requested.',
  );
}

export async function decideTenancyApplicationReview(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await applicationContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const value = parseModuleInput(applicationReviewDecisionInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_application_review',
    {
      p_society_id: societyId,
      p_application_id: value.applicationId,
      p_expected_version: value.expectedVersion,
      p_action: value.decision,
      p_reason: value.reason,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The refusal review decision was not saved.',
  );
}

export async function withdrawTenancyApplication(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await applicationContext(
    'tenancy:applications:own',
    true,
    requestId,
  );
  const value = parseModuleInput(applicationWithdrawInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_application_withdraw',
    {
      p_society_id: societyId,
      p_application_id: value.applicationId,
      p_expected_version: value.expectedVersion,
      p_reason: value.reason,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The application was not withdrawn.',
  );
}

export async function issueTenancyApplicationCertificate(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await applicationContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const value = parseModuleInput(applicationIssueInputSchema, input);
  const preparation = await callModuleRpc(
    context,
    'tenancy_application_certificate_prepare',
    {
      p_society_id: societyId,
      p_application_id: value.applicationId,
      p_expected_version: value.expectedVersion,
      p_signatory_designation: value.signatoryDesignation,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    applicationPreparationSchema,
    'The private certificate was not prepared.',
  );
  if (preparation.status === 'issued') return preparation.certificate_id;
  const expectedBytes = await storePreparedTenancyApplicationCertificate(
    context,
    preparation,
  );
  const { attestTenancyApplicationCertificatePrivileged } =
    await import('@/core/privileged/tenancy');
  await attestTenancyApplicationCertificatePrivileged({
    societyId,
    applicationId: value.applicationId,
    issuerId: context.userId,
    path: preparation.path,
    expectedBytes,
    requestId: context.requestId,
  });
  return callModuleRpc(
    context,
    'tenancy_application_certificate_issue',
    {
      p_society_id: societyId,
      p_application_id: value.applicationId,
      p_expected_version: preparation.expected_version,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The private certificate was not issued. Current eligibility and facts are required.',
  );
}

export async function revokeTenancyApplicationCertificate(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await applicationContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const value = parseModuleInput(applicationRevokeInputSchema, input);
  await callModuleRpc(
    context,
    'tenancy_application_certificate_revoke',
    {
      p_society_id: societyId,
      p_application_id: value.applicationId,
      p_certificate_id: value.certificateId,
      p_reason: value.reason,
      p_request_id: context.requestId,
    },
    z.null(),
    'The certificate was not revoked.',
  );
}
