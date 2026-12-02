// Prepare, attest, issue, list and supersede tenancy certificates.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../../core/db/validated-rpc';
import { AppError } from '../../../../core/errors';
import { attestTenancyCertificatePrivileged } from '../../../../core/privileged';
import { storePreparedTenancyCertificate } from './files';
import {
  certificateIssueInputSchema,
  certificatePrepareInputSchema,
  certificatePreparationSchema,
  certificateSupersedeInputSchema,
  certificatesPageSchema,
} from '../../schemas/transfers/validation';
import { getTransferCase } from './case-operations';
import { getClearanceHandover } from './clearance-operations';
import {
  getTransferContext,
  getTransferReadContext,
} from './operation-context';

export async function listTenancyCertificates(input: unknown = {}) {
  const requestContext = await getTransferReadContext();
  const values = parseModuleInput(
    z
      .object({
        limit: z.number().int().min(1).max(100).default(25),
        offset: z.number().int().nonnegative().default(0),
      })
      .strict(),
    input,
  );
  return callModuleRpc(
    requestContext,
    'tenancy_certificates_page',
    {
      p_society_id: requestContext.societyId,
      p_limit: values.limit,
      p_offset: values.offset,
    },
    certificatesPageSchema,
    'Could not load tenancy certificates. Refresh and retry.',
  );
}

export async function issueTenancyCertificate(
  input: unknown,
  requestId: string,
) {
  const requestContext = await getTransferContext(
    'tenancy:manage',
    true,
    requestId,
  );
  if (!requestContext.societyId) throw new AppError('FORBIDDEN');
  const values = parseModuleInput(certificatePrepareInputSchema, input);
  const preparation = await callModuleRpc(
    requestContext,
    'tenancy_certificate_prepare',
    {
      p_society_id: requestContext.societyId,
      p_move_id: values.moveId,
      p_case_id: values.caseId,
      p_purpose: values.purpose,
      p_signatory_designation: values.signatoryDesignation,
      p_client_request_id: values.clientRequestId,
      p_request_id: requestContext.requestId,
    },
    certificatePreparationSchema,
    'The certificate was not prepared. Complete the target, recheck dues and confirm the signatory.',
  );
  if (preparation.status === 'issued') return preparation.certificate_id;
  const handover = preparation.handover_id
    ? await getClearanceHandover(preparation.handover_id)
    : null;
  const transfer =
    values.caseId && handover?.handover.responsible_transfer_party_id
      ? await getTransferCase(values.caseId)
      : null;
  const responsibleName =
    transfer?.parties.find(
      (party) => party.id === handover?.handover.responsible_transfer_party_id,
    )?.name ??
    preparation.parties.find(
      (party) =>
        party.membership_id === handover?.handover.responsible_membership_id,
    )?.name ??
    null;
  let approvingAdminName: string | null = null;
  if (handover?.handover.approved_by) {
    const { data, error } = await requestContext.db
      .from('profiles')
      .select('full_name')
      .eq('id', handover.handover.approved_by)
      .maybeSingle();
    if (error) {
      throw new Error(
        'Could not verify the handover approving administrator.',
        { cause: error },
      );
    }
    approvingAdminName = data?.full_name ?? null;
  }
  const expectedBytes = await storePreparedTenancyCertificate(
    requestContext,
    preparation,
    handover,
    responsibleName,
    approvingAdminName,
  );
  await attestTenancyCertificatePrivileged({
    societyId: requestContext.societyId,
    moveId: values.moveId,
    caseId: values.caseId,
    issuerId: requestContext.userId,
    path: preparation.path,
    expectedBytes,
    requestId: requestContext.requestId,
  });
  return callModuleRpc(
    requestContext,
    'tenancy_certificate_issue',
    {
      p_society_id: requestContext.societyId,
      p_move_id: values.moveId,
      p_case_id: values.caseId,
      p_expected_version: preparation.expected_version,
      p_request_id: requestContext.requestId,
    },
    z.uuid(),
    'The certificate was not issued. Dues or the verified artifact changed; prepare again.',
  );
}

export async function supersedeTenancyCertificate(
  input: unknown,
  requestId: string,
) {
  const requestContext = await getTransferContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(certificateSupersedeInputSchema, input);
  return callModuleRpc(
    requestContext,
    'tenancy_certificate_supersede',
    {
      p_society_id: requestContext.societyId,
      p_certificate_id: values.certificateId,
      p_replacement_certificate_id: values.replacementCertificateId,
      p_reason: values.reason,
      p_request_id: requestContext.requestId,
    },
    z.null(),
    'The certificate was not superseded. Refresh and choose a replacement for the same target.',
  );
}

export const certificateIssueActionSchema = certificateIssueInputSchema;
