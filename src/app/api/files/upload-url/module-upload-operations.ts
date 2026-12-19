// Issue uploads whose domain module owns authorization and path creation.
// Authorize and issue each supported private-file upload token.
// Issue owner-scoped upload tokens after verifying module, society and file limits.
import { amenityDepositUploadInputSchema } from '@/modules/amenity/schemas/validation';
import { prepareAmenityDepositEvidenceUpload } from '@/modules/amenity/server/deposit-files';
import { prepareMeteringPhotoUpload } from '@/modules/metering/server/files';
import { prepareParkingPhotoUpload } from '@/modules/parking/server/files';
import { preparePatrolPhotoUpload } from '@/modules/patrol/server/files';
import { handoverFileUploadInputSchema } from '@/modules/structure/schemas/handover-validation';
import { prepareHandoverFileUpload } from '@/modules/structure/server/handover-files';
import { tenancyProofKindSchema } from '@/modules/tenancy/schemas/moves/validation';
import { clearanceUploadInputSchema } from '@/modules/tenancy/schemas/transfers/validation';
import {
  prepareTenancyProofUpload,
  prepareTenancyRenewalUpload,
} from '@/modules/tenancy/server/moves/files';
import { prepareClearanceFileUpload } from '@/modules/tenancy/server/transfers/files';
import { prepareTenancyApplicationUpload } from '@/modules/tenancy/server/transfers/application-operations';
import { prepareTenancyPermitEvidenceUpload } from '@/modules/tenancy/server/transfers/permit-outcomes';
import { z } from 'zod';
import { enforceRateLimit } from '../../../../core/rate-limit';
import type { RequestContext } from '../../../../core/tenancy/request-context';

import type { FileIssueInput } from './upload-schemas';

export type ModuleFileIssueInput = Extract<
  FileIssueInput,
  {
    bucket:
      | 'parking-photos'
      | 'patrol-photos'
      | 'metering-photos'
      | 'handover-photos'
      | 'amenity-deposit-evidence'
      | 'tenancy-files';
  }
>;

export function isModuleFileIssueInput(
  input: FileIssueInput,
): input is ModuleFileIssueInput {
  return (
    input.bucket === 'parking-photos' ||
    input.bucket === 'patrol-photos' ||
    input.bucket === 'metering-photos' ||
    input.bucket === 'handover-photos' ||
    input.bucket === 'amenity-deposit-evidence' ||
    input.bucket === 'tenancy-files'
  );
}

export async function issueModuleFileUpload(
  context: RequestContext,
  input: ModuleFileIssueInput,
) {
  if (input.bucket === 'parking-photos') {
    const path = await prepareParkingPhotoUpload(context, input);
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the parking photo upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }

  if (input.bucket === 'patrol-photos') {
    const path = await preparePatrolPhotoUpload(context, input);
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the incident photo upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }

  if (input.bucket === 'metering-photos') {
    const path = await prepareMeteringPhotoUpload(context, input);
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the meter photo upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }

  if (input.bucket === 'handover-photos') {
    const path = await prepareHandoverFileUpload(
      context,
      handoverFileUploadInputSchema.parse(input),
    );
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the handover file upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }

  if (input.bucket === 'amenity-deposit-evidence') {
    const path = await prepareAmenityDepositEvidenceUpload(
      context,
      amenityDepositUploadInputSchema.parse(input),
    );
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the deposit evidence upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }

  if (input.bucket === 'tenancy-files') {
    const path =
      input.permitId !== undefined
        ? await prepareTenancyPermitEvidenceUpload(context, {
            permitId: input.permitId,
            contentType: input.contentType,
            sizeBytes: input.sizeBytes,
          })
        : input.applicationOccupancyId !== undefined
          ? await prepareTenancyApplicationUpload(context, {
              occupancyId: input.applicationOccupancyId,
              contentType: input.contentType,
              sizeBytes: input.sizeBytes,
            })
          : input.occupancyId !== undefined
            ? await prepareTenancyRenewalUpload(context, {
                occupancyId: input.occupancyId,
                contentType: input.contentType,
                sizeBytes: input.sizeBytes,
              })
            : input.handoverId !== undefined
              ? await prepareClearanceFileUpload(
                  context,
                  clearanceUploadInputSchema.parse({
                    handoverId: input.handoverId,
                    coveredTransferPartyId:
                      input.coveredTransferPartyId ?? null,
                    coveredMembershipId: input.coveredMembershipId ?? null,
                    contentType: input.contentType,
                    sizeBytes: input.sizeBytes,
                  }),
                )
              : await prepareTenancyProofUpload(context, {
                  moveId: z.uuid().parse(input.moveId),
                  kind: tenancyProofKindSchema.parse(input.kind),
                  contentType: input.contentType,
                  sizeBytes: input.sizeBytes,
                });
    await enforceRateLimit(
      'fileUploadUserHourly',
      context.userId,
      context.requestId,
    );
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new Error('Could not issue the tenant proof upload token.', {
        cause: error,
      });
    }
    return { path, signedUrl: data.signedUrl };
  }
  throw new Error('The module upload request was not supported.');
}
