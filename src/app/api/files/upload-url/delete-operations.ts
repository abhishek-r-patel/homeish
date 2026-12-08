// Authorize and remove each supported unattached private file.
// Issue owner-scoped upload tokens after verifying module, society and file limits.
import { readBillingPaymentDetails } from '@/modules/billing/server/queries';
import {
  AppError,
  ConflictError,
  ValidationError,
} from '../../../../core/errors';
import {
  isBillingQrPath,
  isSocietyLogoPath,
} from '../../../../core/files/attachments';
import { authorizeRequest } from '../../../../core/permissions/authorize';
import type { RequestContext } from '../../../../core/tenancy/request-context';

import { canManageSociety, getSociety } from './upload-context';
import type { FileDeleteInput } from './upload-schemas';

export async function deleteUploadedFile(
  context: RequestContext,
  input: FileDeleteInput,
) {
  if (input.bucket === 'support-files') {
    const match = input.path.match(
      /^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/support\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png)$/i,
    );
    if (
      !match?.[1] ||
      match[1] !== context.societyId ||
      match[2] !== context.userId
    ) {
      throw new ValidationError({ path: 'Choose a valid support screenshot.' });
    }
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .remove([input.path]);
    if (error) {
      throw new Error('Could not remove the unattached support screenshot.', {
        cause: error,
      });
    }
    if (!data?.some(({ name }) => name === input.path)) {
      throw new ConflictError('invalid_state');
    }
    return {};
  }
  if (input.bucket === 'staff-photos') {
    const match = input.path.match(
      /^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/staff\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png)$/i,
    );
    const societyId = match?.[1];
    const uploaderId = match?.[2];
    if (!societyId || !uploaderId || context.societyId !== societyId) {
      throw new ValidationError({
        path: 'Choose a valid staff photo.',
      });
    }
    authorizeRequest(context, {
      moduleKey: 'staff',
      permission: context.roles.includes('admin')
        ? 'staff:manage'
        : 'staff:register',
      write: true,
    });
    if (!context.roles.includes('admin') && uploaderId !== context.userId) {
      throw new AppError('FORBIDDEN');
    }
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .remove([input.path]);
    if (error) {
      throw new Error('Could not remove the unattached staff photo.', {
        cause: error,
      });
    }
    if (!data?.some(({ name }) => name === input.path)) {
      throw new ConflictError('invalid_state');
    }
    return {};
  }
  const billingSocietyId = input.path.split('/')[0] ?? '';
  if (isBillingQrPath(input.path, billingSocietyId)) {
    authorizeRequest(context, {
      moduleKey: 'billing',
      permission: 'billing:payment_details:manage',
      write: true,
    });
    if (context.societyId !== billingSocietyId) {
      throw new AppError('FORBIDDEN');
    }
    const details = await readBillingPaymentDetails(context, billingSocietyId);
    if (details?.qr_path === input.path) {
      throw new ConflictError('invalid_state');
    }
    const { error } = await context.db.storage
      .from(input.bucket)
      .remove([input.path]);
    if (error) throw new Error('Could not remove the unused QR image.');
    return {};
  }
  const match = input.path.match(
    /^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/logos\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png)$/i,
  );
  const societyId = match?.[1];
  if (!societyId || !isSocietyLogoPath(input.path, societyId)) {
    throw new ValidationError({ path: 'Choose a valid logo file.' });
  }
  canManageSociety(context, societyId);
  const society = await getSociety(context, societyId);
  if (society.logo_path === input.path) {
    throw new ConflictError('invalid_state');
  }

  const { error } = await context.db.storage
    .from(input.bucket)
    .remove([input.path]);
  if (error) {
    throw new Error('Could not remove the unattached society logo.', {
      cause: error,
    });
  }
  return {};
}
