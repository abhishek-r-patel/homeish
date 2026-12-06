// Read and save P50 consent records and polls.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { AppError } from '../../../core/errors';
import {
  FILE_CONTENT_TYPES,
  verifyFileAttachment,
} from '../../../core/files/attachments';
import { canAdminEditAllModuleSettings } from '../../../core/modules/setting-access';
import { contextFor } from './operation-context';
import {
  majorWorksConsentMethodInputSchema,
  majorWorksConsentPollInputSchema,
  majorWorksConsentRecordInputSchema,
  majorWorksConsentViewSchema,
  majorWorksMyConsentsSchema,
} from '@/modules/major-works/schemas/consent-validation';

export async function setMajorWorksConsentMethod(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksConsentMethodInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_consent_method_set',
    {
      p_society_id: societyId,
      p_method: value.method,
      p_confirmed: value.confirmed,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.object({ method: z.string(), confirmed: z.boolean() }).strict(),
    'Choose a method and confirm responsibility before using poll consent.',
  );
}

export async function getMajorWorksConsents(proposalId: string) {
  const { context, societyId } = await contextFor('admin_read');
  const result = await callModuleRpc(
    context,
    'major_works_consents_get',
    {
      p_society_id: societyId,
      p_proposal_id: z.uuid().parse(proposalId),
    },
    majorWorksConsentViewSchema,
    'Could not load redevelopment consents.',
  );
  return {
    ...result,
    can_edit_settings: await canAdminEditAllModuleSettings(
      'major_works',
      context,
    ),
    records: await Promise.all(
      result.records.map(async (record) => {
        if (!record.signed_form_path) {
          return { ...record, signed_form_url: null };
        }
        const { data, error } = await context.db.storage
          .from('major-works-files')
          .createSignedUrl(record.signed_form_path, 300);
        if (error || !data) {
          throw new Error('Could not open the private consent form.', {
            cause: error,
          });
        }
        return { ...record, signed_form_url: data.signedUrl };
      }),
    ),
  };
}

export async function recordMajorWorksConsent(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksConsentRecordInputSchema, input);
  if (value.signedFormPath) {
    if (!context.userId) throw new AppError('FORBIDDEN');
    await verifyFileAttachment(context, {
      bucket: 'major-works-files',
      contentTypes: FILE_CONTENT_TYPES,
      maxBytes: 10 * 1024 * 1024,
      ownerPath: `${societyId}/${context.userId}/consents`,
      path: value.signedFormPath,
      societyId,
    });
  }
  return callModuleRpc(
    context,
    'major_works_consent_record',
    {
      p_society_id: societyId,
      p_proposal_id: value.proposalId,
      p_unit_id: value.unitId,
      p_status: value.status,
      p_signed_form_path: value.signedFormPath,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Choose a valid owner unit and consent response.',
  );
}

export async function createMajorWorksConsentPoll(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await contextFor('manage', requestId);
  const value = parseModuleInput(majorWorksConsentPollInputSchema, input);
  return callModuleRpc(
    context,
    'major_works_consent_poll_create',
    {
      p_society_id: societyId,
      p_proposal_id: value.proposalId,
      p_confirmed: value.confirmed,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Confirm the poll consent method and choose an active proposal.',
  );
}

export async function listMyMajorWorksConsents() {
  const { context, societyId } = await contextFor('resident_read');
  return callModuleRpc(
    context,
    'major_works_my_consents_get',
    { p_society_id: societyId },
    majorWorksMyConsentsSchema,
    'Could not load your redevelopment consent status.',
  );
}
