// Prepare, verify and privately stream package-only damage evidence.
import 'server-only';
import { z } from 'zod';
import { AppError } from '../../../core/errors';
import {
  downloadDeliveryDamagePrivileged,
  issueDeliveryDamageUploadPrivileged,
  runDeliveryCustodyPrivileged,
  verifyDeliveryDamageUploadPrivileged,
} from '../../../core/privileged';
import { enforceRateLimit } from '../../../core/rate-limit';
import { getContext, rpc } from './service-helpers';
import { requireCustodyGuard } from './custody-access';
import { uuid } from '../schemas/delivery';

const imageTypeSchema = z.enum(['image/jpeg', 'image/png']);
const uploadIssueSchema = z
  .object({
    operation: z.literal('issue'),
    entryId: uuid,
    contentType: imageTypeSchema,
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .max(5 * 1024 * 1024),
  })
  .strict();

export async function issueDeliveryDamageUpload(
  input: unknown,
  requestId: string,
) {
  const parsed = uploadIssueSchema.parse(input);
  const { context, societyId, guard } = await requireCustodyGuard();
  await enforceRateLimit('fileUploadGuardHourly', guard.id, requestId);
  const extension = parsed.contentType === 'image/jpeg' ? 'jpg' : 'png';
  const path = `${societyId}/damage/${parsed.entryId}/${crypto.randomUUID()}.${extension}`;
  const signedUrl = await issueDeliveryDamageUploadPrivileged(path);
  await runDeliveryCustodyPrivileged('delivery_damage_upload_issue', {
    p_actor_id: context.userId,
    p_entry_id: parsed.entryId,
    p_guard_id: guard.id,
    p_object_path: path,
    p_content_type: parsed.contentType,
    p_size_bytes: parsed.sizeBytes,
  });
  return {
    path,
    signedUrl,
  };
}

export async function attachDeliveryDamage(input: unknown, requestId: string) {
  const parsed = z
    .object({
      entryId: uuid,
      path: z.string().min(1).max(500),
      contentType: imageTypeSchema,
      sizeBytes: z
        .number()
        .int()
        .min(1)
        .max(5 * 1024 * 1024),
      expectedVersion: z.number().int().nonnegative(),
    })
    .strict()
    .parse(input);
  const { context, societyId, guard } = await requireCustodyGuard();
  const expectedDirectory = `${societyId}/damage/${parsed.entryId}/`;
  if (!parsed.path.startsWith(expectedDirectory)) {
    throw new AppError('FORBIDDEN');
  }
  await verifyDeliveryDamageUploadPrivileged(
    parsed.path,
    parsed.contentType,
    parsed.sizeBytes,
  );
  return runDeliveryCustodyPrivileged('delivery_damage_prepare', {
    p_actor_id: context.userId,
    p_entry_id: parsed.entryId,
    p_guard_id: guard.id,
    p_object_path: parsed.path,
    p_content_type: parsed.contentType,
    p_size_bytes: parsed.sizeBytes,
    p_expected_version: parsed.expectedVersion,
    p_request_id: requestId,
  });
}

export async function decideDeliveryDamage(
  caseId: string,
  decision: 'keep' | 'return',
  requestId: string,
) {
  const { context } = await getContext('delivery:household', true);
  return rpc(
    context,
    'delivery_damage_decide',
    {
      p_case_id: uuid.parse(caseId),
      p_decision: z.enum(['keep', 'return']).parse(decision),
      p_request_id: requestId,
    },
    'Could not record the damage decision.',
  );
}

export async function downloadAuthorizedDeliveryDamage(input: unknown) {
  const parsed = z
    .object({ operation: z.literal('view'), fileId: uuid })
    .strict()
    .parse(input);
  const { context } = await getContext('delivery:list');
  const result = await rpc<unknown>(
    context,
    'delivery_damage_file_authorize',
    { p_file_id: parsed.fileId },
    'Could not load the damage photo.',
  );
  const file = z
    .object({
      path: z.string(),
      contentType: z.enum(['image/jpeg', 'image/png']),
      sizeBytes: z.number().int().positive(),
    })
    .strict()
    .parse(result);
  const bytes = await downloadDeliveryDamagePrivileged(file.path);
  return { ...file, bytes };
}
