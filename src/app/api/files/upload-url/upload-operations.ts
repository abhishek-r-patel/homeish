// Authorize and issue each supported private-file upload token.
// Issue owner-scoped upload tokens after verifying module, society and file limits.
import { readBillingPaymentDetails } from '@/modules/billing/server/queries';
import { AppError, ConflictError } from '../../../../core/errors';
import { isSocietyLogoPath } from '../../../../core/files/attachments';
import { authorizeRequest } from '../../../../core/permissions/authorize';
import { enforceRateLimit } from '../../../../core/rate-limit';
import type { RequestContext } from '../../../../core/tenancy/request-context';

import {
  isModuleFileIssueInput,
  issueModuleFileUpload,
} from './module-upload-operations';
import { canManageSociety, getSociety } from './upload-context';
import type { FileIssueInput } from './upload-schemas';

export async function issueFileUpload(
  context: RequestContext,
  input: FileIssueInput,
) {
  if (input.bucket === 'support-files') {
    if (
      !context.societyId ||
      !context.roles.some(
        (role) =>
          role === 'resident' ||
          role === 'hk_supervisor' ||
          role === 'committee' ||
          role === 'admin',
      ) ||
      !['trial', 'active'].includes(context.societyStatus ?? '')
    ) {
      throw new AppError('FORBIDDEN');
    }
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const extension = input.contentType === 'image/jpeg' ? 'jpg' : 'png';
    const path = `${context.societyId}/support/${context.userId}/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await context.db.storage
      .from('support-files')
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the support screenshot upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }
  if (isModuleFileIssueInput(input)) {
    return issueModuleFileUpload(context, input);
  }

  if (input.bucket === 'payment-proofs') {
    authorizeRequest(context, {
      moduleKey: 'billing',
      permission: 'billing:payments:submit',
      write: true,
    });
    const societyId = context.societyId;
    if (!societyId) throw new AppError('FORBIDDEN');
    const [unitResult, occupancyResult] = await Promise.all([
      context.db
        .from('units')
        .select('id')
        .eq('id', input.unitId)
        .eq('society_id', societyId)
        .eq('active', true)
        .maybeSingle(),
      context.db
        .from('unit_occupants')
        .select('id, memberships!inner(user_id, status)')
        .eq('unit_id', input.unitId)
        .eq('society_id', societyId)
        .eq('status', 'active')
        .eq('memberships.user_id', context.userId)
        .eq('memberships.status', 'active')
        .limit(1),
    ]);
    if (unitResult.error || occupancyResult.error) {
      throw new Error('Could not verify the payment proof unit.', {
        cause: unitResult.error ?? occupancyResult.error,
      });
    }
    if (!unitResult.data || occupancyResult.data.length === 0) {
      throw new AppError('NOT_FOUND');
    }
    await enforceRateLimit(
      'billingSubmitUserHourly',
      context.userId,
      context.requestId,
    );
    const extension = input.contentType === 'image/jpeg' ? 'jpg' : 'png';
    const path = `${societyId}/${input.unitId}/payments/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the payment proof upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }
  if (input.bucket === 'request-files') {
    authorizeRequest(context, {
      moduleKey: 'service_request',
      permission: 'request:create',
      write: true,
    });
    const societyId = context.societyId;
    if (!societyId) throw new AppError('FORBIDDEN');
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const extension = input.contentType === 'image/jpeg' ? 'jpg' : 'png';
    const directory = `${societyId}/${context.userId}/requests/${input.requestId}`;
    const path = `${directory}/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the request photo upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }
  if (input.bucket === 'poll-dispute-files') {
    authorizeRequest(context, {
      moduleKey: 'poll',
      permission: 'poll:vote',
      write: true,
    });
    const societyId = context.societyId;
    if (!societyId) throw new AppError('FORBIDDEN');
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const extension =
      input.contentType === 'image/jpeg'
        ? 'jpg'
        : input.contentType === 'image/png'
          ? 'png'
          : 'pdf';
    const path = `${societyId}/elections/${input.electionId}/disputes/${context.userId}/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the election dispute upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }
  if (input.bucket === 'major-works-files') {
    authorizeRequest(context, {
      moduleKey: 'major_works',
      permission: 'major_works:manage',
      write: true,
    });
    const societyId = context.societyId;
    if (!societyId) throw new AppError('FORBIDDEN');
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const extension =
      input.contentType === 'image/jpeg'
        ? 'jpg'
        : input.contentType === 'image/png'
          ? 'png'
          : 'pdf';
    const directory =
      input.kind === 'audit_report'
        ? 'audits'
        : input.kind === 'quote'
          ? 'quotes'
          : input.kind === 'proposal'
            ? 'proposals'
            : 'consents';
    const path = `${societyId}/${context.userId}/${directory}/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the major-works upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }
  if (
    input.bucket === 'notice-files' ||
    input.bucket === 'amc-files' ||
    input.bucket === 'expense-files'
  ) {
    const target = {
      'notice-files': { moduleKey: 'notice', permission: 'notice:create' },
      'amc-files': { moduleKey: 'amc', permission: 'amc:manage' },
      'expense-files': {
        moduleKey: 'expense',
        permission: 'expense:manage',
      },
    } as const;
    authorizeRequest(context, {
      ...target[input.bucket],
      write: true,
    });
    const societyId = context.societyId;
    if (!societyId) throw new AppError('FORBIDDEN');
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const extension =
      input.contentType === 'image/jpeg'
        ? 'jpg'
        : input.contentType === 'image/png'
          ? 'png'
          : 'pdf';
    const directory =
      input.bucket === 'notice-files'
        ? `${societyId}/notices/${input.requestId}`
        : input.bucket === 'amc-files'
          ? `${societyId}/${context.userId}/amc`
          : input.bucket === 'expense-files' &&
              input.savingsInitiativeId !== undefined
            ? `${societyId}/savings/${input.savingsInitiativeId}`
            : `${societyId}/${context.userId}/expense`;
    const path = `${directory}/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the private attachment upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }
  if (input.bucket === 'staff-photos') {
    const permission = context.roles.includes('admin')
      ? 'staff:manage'
      : 'staff:register';
    authorizeRequest(context, {
      moduleKey: 'staff',
      permission,
      write: true,
    });
    const societyId = context.societyId;
    if (!societyId) throw new AppError('FORBIDDEN');
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const extension = input.contentType === 'image/jpeg' ? 'jpg' : 'png';
    const path = `${societyId}/staff/${context.userId}/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the staff photo upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }
  if (input.bucket === 'visitor-photos' || input.bucket === 'delivery-photos') {
    const moduleKey =
      input.bucket === 'visitor-photos' ? 'visitor' : 'delivery';
    const permission =
      input.bucket === 'visitor-photos' ? 'visitor:create' : 'delivery:create';
    authorizeRequest(context, {
      moduleKey,
      permission,
      write: true,
    });
    const societyId = context.societyId;
    if (!societyId) throw new AppError('FORBIDDEN');
    const { data: unit, error: unitError } = await context.db
      .from('units')
      .select('id')
      .eq('id', input.unitId)
      .eq('society_id', societyId)
      .eq('active', true)
      .maybeSingle();
    if (unitError) {
      throw new Error('Could not verify the visitor photo unit.', {
        cause: unitError,
      });
    }
    if (!unit) throw new AppError('NOT_FOUND');
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const extension = input.contentType === 'image/jpeg' ? 'jpg' : 'png';
    const directory =
      input.bucket === 'visitor-photos' ? 'visitors' : 'deliveries';
    const path = `${societyId}/${input.unitId}/${directory}/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error(`Could not issue the ${directory} photo upload token.`, {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }
  if (input.purpose === 'billing-qr') {
    authorizeRequest(context, {
      moduleKey: 'billing',
      permission: 'billing:payment_details:manage',
      write: true,
    });
    if (context.societyId !== input.societyId) {
      throw new AppError('FORBIDDEN');
    }
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const details = await readBillingPaymentDetails(context, input.societyId);
    const directory = `${input.societyId}/billing-qr`;
    const { data: files, error: listError } = await context.db.storage
      .from(input.bucket)
      .list(directory, { limit: 3 });
    if (listError) {
      throw new Error('Could not check the QR image file count.');
    }
    if (files.length >= (details?.qr_path ? 2 : 1)) {
      throw new ConflictError('limit_reached');
    }
    const extension = input.contentType === 'image/jpeg' ? 'jpg' : 'png';
    const path = `${directory}/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the QR image upload token.');
    }
    return { path, signedUrl: data.signedUrl };
  }
  canManageSociety(context, input.societyId);
  await enforceRateLimit(
    'fileUploadUserHourly',
    context.userId,
    context.requestId,
  );
  const society = await getSociety(context, input.societyId);
  if (
    society.logo_path !== null &&
    !isSocietyLogoPath(society.logo_path, input.societyId)
  ) {
    throw new AppError('CONFLICT', { reason: 'invalid_state' });
  }

  const directory = `${input.societyId}/logos`;
  const { data: files, error: listError } = await context.db.storage
    .from(input.bucket)
    .list(directory, { limit: 3 });
  if (listError) {
    throw new Error('Could not check the society logo file count.', {
      cause: listError,
    });
  }
  const maxStoredFiles = society.logo_path === null ? 1 : 2;
  if (files.length >= maxStoredFiles) {
    throw new ConflictError('limit_reached');
  }

  const extension = input.contentType === 'image/jpeg' ? 'jpg' : 'png';
  const path = `${directory}/${crypto.randomUUID()}.${extension}`;
  const { data, error } = await context.db.storage
    .from(input.bucket)
    .createSignedUploadUrl(path);
  if (error || !data) {
    throw new Error('Could not issue the society logo upload token.', {
      cause: error,
    });
  }
  return { path, signedUrl: data.signedUrl };
}
