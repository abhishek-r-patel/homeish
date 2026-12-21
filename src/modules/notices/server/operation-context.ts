// Share notice permission checks, input parsing and attachment verification.
import 'server-only';
import { z } from 'zod';
import {
  AppError,
  createRequestId,
  ValidationError,
} from '../../../core/errors';
import {
  MAX_FILE_BYTES,
  verifyFileAttachment,
} from '../../../core/files/attachments';
import { authorizeRequest } from '../../../core/permissions/authorize';
import {
  buildRequestContext,
  type RequestContext,
} from '../../../core/tenancy/request-context';
import {
  NOTICE_ATTACHMENT_CONTENT_TYPES,
  noticeFileFolder,
} from '../schemas/validation';

type NoticePermission =
  | 'notice:list'
  | 'notice:create'
  | 'notice:manage'
  | 'notice:archive'
  | 'notice:plan'
  | 'notice:propose_plan'
  | 'notice:acknowledge'
  | 'notice:suggest'
  | 'notice:suggestion:review'
  | 'notice:suggestion:release';

export async function getContext(
  permission: NoticePermission,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'notice', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}

export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new ValidationError(
    Object.fromEntries(
      parsed.error.issues.map((issue) => [
        String(issue.path[0] ?? 'form'),
        issue.message,
      ]),
    ),
  );
}

export function isManager(context: RequestContext) {
  return context.roles.some((role) => role === 'admin' || role === 'committee');
}

export function requireFutureExpiry(expiresAt: string | null) {
  if (expiresAt !== null && Date.parse(expiresAt) <= Date.now()) {
    throw new ValidationError({ expiresAt: 'Choose a future expiry time.' });
  }
}

export async function verifiedAttachment(
  context: RequestContext,
  societyId: string,
  path: string | null,
  currentPath: string | null = null,
) {
  if (path === null) return null;
  if (path === currentPath) return { path };
  const ownerPath = noticeFileFolder(path, societyId);
  if (!ownerPath)
    throw new ValidationError({ attachmentPath: 'Upload the file again.' });
  const file = await verifyFileAttachment(context, {
    bucket: 'notice-files',
    contentTypes: NOTICE_ATTACHMENT_CONTENT_TYPES,
    maxBytes: MAX_FILE_BYTES,
    ownerPath,
    path,
    societyId,
  });
  return {
    path,
    content_type: file.contentType,
    size_bytes: String(file.sizeBytes),
  };
}

export async function removeReplacedAttachment(
  context: RequestContext,
  previousPath: string | null,
  savedPath: string | null,
) {
  if (!previousPath || previousPath === savedPath) return;
  try {
    const { error } = await context.db.storage
      .from('notice-files')
      .remove([previousPath]);
    if (error) throw new Error('Notice attachment cleanup failed.');
  } catch {
    try {
      context.logger.warn('NOTICE_ATTACHMENT_CLEANUP_FAILED');
    } catch {
      // Cleanup logging is best effort and must not replace the successful notice save.
    }
  }
}
