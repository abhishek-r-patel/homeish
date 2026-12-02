// Share validated staff request context, private-photo guards and result types.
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
import { buildRequestContext } from '../../../core/tenancy/request-context';
import type { Staff, StaffGateItem } from '../schemas/validation';

export type StaffPermission =
  | 'staff:list'
  | 'staff:manage'
  | 'staff:review'
  | 'staff:settings:manage'
  | 'staff:register'
  | 'staff:attendance'
  | 'staff:day_block'
  | 'staff:gate'
  | 'staff:notes:read'
  | 'staff:notes:manage';

export type StaffWorkspaceMember = Staff & { photoUrl: string | null };
export type GateStaffWorkspaceMember = StaffGateItem & {
  photoUrl: string | null;
};

export async function getStaffOperationContext(
  permission: StaffPermission,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'staff', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}

export function parseStaffInput<T>(schema: z.ZodType<T>, input: unknown): T {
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

function staffPhotoOwnerPath(
  path: string,
  societyId: string,
  userId: string,
  requireOwner: boolean,
) {
  const parts = path.split('/');
  if (
    parts.length !== 4 ||
    parts[0] !== societyId ||
    parts[1] !== 'staff' ||
    !z.uuid().safeParse(parts[2]).success ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png)$/i.test(
      parts[3] ?? '',
    ) ||
    (requireOwner && parts[2] !== userId)
  ) {
    throw new ValidationError({ photoPath: 'Upload the staff photo again.' });
  }
  return parts.slice(0, 3).join('/');
}

export async function verifyStaffPhoto(
  context: Awaited<ReturnType<typeof buildRequestContext>>,
  societyId: string,
  path: string | null,
  required: boolean,
  requireOwner: boolean,
) {
  if (!path) {
    if (required)
      throw new ValidationError({ photoPath: 'Upload a staff photo.' });
    return;
  }
  const ownerPath = staffPhotoOwnerPath(
    path,
    societyId,
    context.userId,
    requireOwner,
  );
  await verifyFileAttachment(context, {
    bucket: 'staff-photos',
    contentTypes: ['image/jpeg', 'image/png'],
    maxBytes: MAX_FILE_BYTES,
    ownerPath,
    path,
    societyId,
  });
}

export async function signStaffPhotos<T extends { photo_path: string | null }>(
  context: Awaited<ReturnType<typeof buildRequestContext>>,
  staff: readonly T[],
) {
  return Promise.all(
    staff.map(async (member) => {
      if (!member.photo_path) return { ...member, photoUrl: null };
      const { data, error } = await context.db.storage
        .from('staff-photos')
        .createSignedUrl(member.photo_path, 300);
      if (error || !data) {
        throw new Error('A staff photo could not be loaded.', { cause: error });
      }
      return { ...member, photoUrl: data.signedUrl };
    }),
  );
}

export async function removeStaffPhoto(
  context: Awaited<ReturnType<typeof buildRequestContext>>,
  path: string,
) {
  try {
    const { error } = await context.db.storage
      .from('staff-photos')
      .remove([path]);
    if (error) throw new Error('Staff photo cleanup failed.', { cause: error });
  } catch {
    try {
      context.logger.warn('staff.photo_cleanup_failed');
    } catch {
      // Cleanup logging must not replace a completed staff write.
    }
  }
}
