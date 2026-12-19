// Issue a five-minute view URL only to society members or verified developers.
import { z } from 'zod';
import { AppError, ValidationError } from '../../../../core/errors';
import {
  isBillingPaymentProofPath,
  isBillingQrPath,
  isSocietyLogoPath,
} from '../../../../core/files/attachments';
import { readBillingPaymentDetails } from '@/modules/billing/server/queries';
import { runFileRoute } from '../../../../core/files/http';
import { authorizeRequest } from '../../../../core/permissions/authorize';
import type { RequestContext } from '../../../../core/tenancy/request-context';
import {
  authoriseTenancyDocumentView,
  authoriseTenancyRenewalView,
} from '@/modules/tenancy/server/moves/files';
import { tenancyDocumentPathSchema } from '@/modules/tenancy/schemas/moves/validation';
import { tenancyRenewalPathSchema } from '@/modules/tenancy/schemas/moves/transition-validation';
import { authoriseTransferDocumentView } from '@/modules/tenancy/server/transfers/files';
import { applicationEvidencePathSchema } from '@/modules/tenancy/schemas/transfers/application-validation';
import { permitEvidencePathSchema } from '@/modules/tenancy/schemas/transfers/permit-validation';
import { transferFilePathSchema } from '@/modules/tenancy/schemas/transfers/validation';
import { authoriseParkingPhotoView } from '@/modules/parking/server/files';
import { parkingPhotoPathSchema } from '@/modules/parking/schemas/validation';
import { authorisePatrolPhotoView } from '@/modules/patrol/server/files';
import { patrolPhotoPathSchema } from '@/modules/patrol/schemas/validation';
import { authoriseMeteringPhotoView } from '@/modules/metering/server/files';
import { meteringPhotoPathSchema } from '@/modules/metering/schemas/validation';
import { authoriseHandoverFileView } from '@/modules/structure/server/handover-files';
import { handoverFilePathSchema } from '@/modules/structure/schemas/handover-validation';
import { authoriseAmenityDepositEvidenceView } from '@/modules/amenity/server/deposit-files';
import { amenityDepositEvidencePathSchema } from '@/modules/amenity/schemas/validation';
import { invokeUntypedRpc } from '@/core/db/untyped-rpc';

const viewSchema = z.discriminatedUnion('bucket', [
  z
    .object({
      bucket: z.literal('support-files'),
      path: z.string().max(500),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('metering-photos'),
      path: meteringPhotoPathSchema,
    })
    .strict(),
  z
    .object({
      bucket: z.literal('handover-photos'),
      path: handoverFilePathSchema,
    })
    .strict(),
  z
    .object({
      bucket: z.literal('amenity-deposit-evidence'),
      path: amenityDepositEvidencePathSchema,
    })
    .strict(),
  z
    .object({
      bucket: z.literal('parking-photos'),
      path: parkingPhotoPathSchema,
    })
    .strict(),
  z
    .object({
      bucket: z.literal('patrol-photos'),
      path: patrolPhotoPathSchema,
    })
    .strict(),
  z
    .object({
      bucket: z.literal('tenancy-files'),
      path: z.union([
        tenancyDocumentPathSchema,
        tenancyRenewalPathSchema,
        transferFilePathSchema,
        applicationEvidencePathSchema,
        permitEvidencePathSchema,
      ]),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('society-assets'),
      path: z.string().max(500),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('delivery-photos'),
      path: z.string().max(500),
    })
    .strict(),
  z
    .object({
      bucket: z.literal('payment-proofs'),
      path: z.string().max(500),
    })
    .strict(),
]);

function parseBody(body: unknown) {
  const parsed = viewSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError({ body: 'The file request is invalid.' });
  }
  if (
    parsed.data.bucket === 'tenancy-files' ||
    parsed.data.bucket === 'parking-photos' ||
    parsed.data.bucket === 'patrol-photos' ||
    parsed.data.bucket === 'metering-photos' ||
    parsed.data.bucket === 'handover-photos' ||
    parsed.data.bucket === 'amenity-deposit-evidence'
  ) {
    return {
      ...parsed.data,
      societyId: parsed.data.path.split('/')[0] ?? '',
    };
  }
  if (parsed.data.bucket === 'support-files') {
    const societyId = parsed.data.path.split('/')[0] ?? '';
    if (!z.uuid().safeParse(societyId).success) {
      throw new ValidationError({ path: 'Choose a valid support screenshot.' });
    }
    return { ...parsed.data, societyId };
  }
  if (parsed.data.bucket === 'delivery-photos') {
    const match = parsed.data.path.match(
      /^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/deliveries\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png)$/i,
    );
    if (!match?.[1]) {
      throw new ValidationError({ path: 'Choose a valid delivery photo.' });
    }
    return { ...parsed.data, societyId: match[1] };
  }
  if (parsed.data.bucket === 'payment-proofs') {
    const societyId = parsed.data.path.split('/')[0] ?? '';
    const unitId = parsed.data.path.split('/')[1] ?? '';
    if (!isBillingPaymentProofPath(parsed.data.path, societyId, unitId)) {
      throw new ValidationError({
        path: 'Choose a valid billing payment proof.',
      });
    }
    return { ...parsed.data, societyId };
  }
  const societyId = parsed.data.path.split('/')[0] ?? '';
  if (
    !isSocietyLogoPath(parsed.data.path, societyId) &&
    !isBillingQrPath(parsed.data.path, societyId)
  ) {
    throw new ValidationError({ path: 'Choose a valid society file.' });
  }
  return { ...parsed.data, societyId };
}

async function authorizeView(context: RequestContext, societyId: string) {
  const isMember = context.memberships.some(
    (membership) => membership.societyId === societyId,
  );
  if (!isMember && context.isDeveloperAccount && !context.mfaVerified) {
    throw new AppError('MFA_REQUIRED');
  }
  if (!isMember && !context.isDeveloperAccount) {
    throw new AppError('FORBIDDEN');
  }
  const { data, error } = await context.db
    .from('societies')
    .select('id')
    .eq('id', societyId)
    .maybeSingle();
  if (error) {
    throw new Error('Could not verify the file owner.', { cause: error });
  }
  if (!data) throw new AppError('NOT_FOUND');
}

export async function POST(request: Request) {
  return runFileRoute(request, '/api/files/url', async (context, body) => {
    const input = parseBody(body);
    if (input.bucket === 'parking-photos') {
      await authoriseParkingPhotoView(context, input.path);
    } else if (input.bucket === 'patrol-photos') {
      await authorisePatrolPhotoView(context, input.path);
    } else if (input.bucket === 'metering-photos') {
      await authoriseMeteringPhotoView(context, input.path);
    } else if (input.bucket === 'handover-photos') {
      await authoriseHandoverFileView(context, input.path);
    } else if (input.bucket === 'amenity-deposit-evidence') {
      await authoriseAmenityDepositEvidenceView(context, input.path);
    } else if (input.bucket === 'tenancy-files') {
      if (input.path.split('/')[1] === 'moves') {
        await authoriseTenancyDocumentView(context, input.path);
      } else if (input.path.split('/')[1] === 'renewals') {
        await authoriseTenancyRenewalView(context, input.path);
      } else {
        await authoriseTransferDocumentView(context, input.path);
      }
    } else if (input.bucket === 'support-files') {
      const allowed = await invokeUntypedRpc<boolean>(
        context.db,
        'support_ticket_file_access',
        { p_path: input.path },
      );
      if (!allowed) throw new AppError('NOT_FOUND');
    } else if (input.bucket === 'delivery-photos') {
      authorizeRequest(context, {
        moduleKey: 'delivery',
        permission: 'delivery:list',
      });
      if (
        context.societyId !== input.societyId ||
        !context.roles.some((role) =>
          ['admin', 'committee', 'guard'].includes(role),
        )
      ) {
        throw new AppError('FORBIDDEN');
      }
    } else if (input.bucket === 'payment-proofs') {
      authorizeRequest(context, {
        moduleKey: 'billing',
        permission: 'billing:payments:read',
      });
      if (
        context.societyId !== input.societyId ||
        !context.roles.some((role) => ['admin', 'committee'].includes(role))
      ) {
        throw new AppError('FORBIDDEN');
      }
    } else if (isBillingQrPath(input.path, input.societyId)) {
      const details = await readBillingPaymentDetails(context, input.societyId);
      if (!context.roles.includes('admin') && details?.qr_path !== input.path) {
        throw new AppError('FORBIDDEN');
      }
    } else {
      await authorizeView(context, input.societyId);
    }
    const expiresIn = 300;
    const { data, error } = await context.db.storage
      .from(input.bucket)
      .createSignedUrl(input.path, expiresIn);
    if (error || !data) {
      throw new Error('Could not issue the society file view URL.', {
        cause: error,
      });
    }
    return { expiresIn, signedUrl: data.signedUrl };
  });
}
