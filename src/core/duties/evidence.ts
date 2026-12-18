// Prepare, verify and authorise private Duty proof without exposing storage paths.
import 'server-only';
import { AppError, createRequestId } from '../errors';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import { authorizeRequest } from '../permissions/authorize';
import { enforceRateLimit } from '../rate-limit';
import { buildRequestContext } from '../tenancy/request-context';
import type { RequestContext } from '../tenancy/request-context';
import { requireIdentifiedGuard } from '../../modules/guards/server/operations';
import {
  dutyProofAuthorizationSchema,
  dutyProofPrepareInputSchema,
  dutyProofPreparationSchema,
  dutyProofVerificationSchema,
  dutyProofVerifyInputSchema,
  dutyProofViewInputSchema,
} from './schemas';

function societyId(context: RequestContext) {
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return context.societyId;
}

export async function prepareDutyProof(
  input: unknown,
  requestId = createRequestId(),
) {
  const values = parseModuleInput(dutyProofPrepareInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:work',
    write: true,
  });
  await enforceRateLimit(
    context.roles.includes('guard')
      ? 'fileUploadGuardHourly'
      : 'fileUploadUserHourly',
    context.userId,
    context.requestId,
  );
  const prepared = await callModuleRpc(
    context,
    'duties_file_prepare',
    {
      p_society_id: societyId(context),
      p_occurrence_id: values.occurrenceId,
      p_content_type: values.contentType,
      p_size_bytes: values.sizeBytes,
      p_submission_request_id: values.submissionRequestId,
      p_preparation_request_id: values.preparationRequestId,
    },
    dutyProofPreparationSchema,
    'Could not prepare the proof upload.',
  );
  const { data, error } = await context.db.storage
    .from('duty-files')
    .createSignedUploadUrl(prepared.path);
  if (error || !data) {
    throw new Error('Could not issue the Duty proof upload token.', {
      cause: error,
    });
  }
  return {
    id: prepared.id,
    signedUrl: data.signedUrl,
    contentType: prepared.content_type,
    sizeBytes: prepared.size_bytes,
  };
}

export async function verifyDutyProof(
  input: unknown,
  requestId = createRequestId(),
) {
  const values = parseModuleInput(dutyProofVerifyInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:work',
    write: true,
  });
  return callModuleRpc(
    context,
    'duties_file_verify',
    {
      p_society_id: societyId(context),
      p_file_id: values.fileId,
    },
    dutyProofVerificationSchema,
    'Could not verify the uploaded proof. Repeat the upload.',
  );
}

export async function authorizeDutyProofView(
  context: RequestContext,
  input: unknown,
) {
  const values = parseModuleInput(dutyProofViewInputSchema, input);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:work',
  });
  if (values.pin) {
    await requireIdentifiedGuard();
  }
  return callModuleRpc(
    context,
    'duties_file_authorize',
    {
      p_society_id: societyId(context),
      p_file_id: values.fileId,
      p_pin: values.pin,
      p_request_id: context.requestId,
    },
    dutyProofAuthorizationSchema,
    'Could not open this proof file. Refresh and try again.',
  );
}
