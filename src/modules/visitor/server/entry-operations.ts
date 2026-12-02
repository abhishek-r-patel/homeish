// Run gate-entry, decision and check-in/out Visitor workflows.
import 'server-only';
import { ValidationError } from '../../../core/errors';
import { retryOnceOnDuplicate } from '../../../core/db/retry-on-duplicate';
import { verifyFileAttachment } from '../../../core/files/attachments';
import {
  checkInVisitorPrivileged,
  checkOutVisitorPrivileged,
  createVisitorEntryPrivileged,
  overrideVisitorPrivileged,
} from '../../../core/privileged';
import { requireIdentifiedGuard } from '../../../core/guards/operations';
import { z } from 'zod';
import {
  uuid,
  visitorEntrySchema,
  type VisitorEntry,
} from '../schemas/visitor';
import {
  currentGuardId,
  getContext,
  parseInput,
  privilegedRpc,
  readVisitorSettings,
  rpc,
} from './service-helpers';

export async function createVisitorEntry(input: unknown, requestId: string) {
  const { context, societyId } = await getContext('visitor:create', true);
  const parsed = parseInput(visitorEntrySchema, input);
  const guardId = await currentGuardId(context, parsed.guardId);
  const settings = await readVisitorSettings(context, societyId);
  if (settings.photo_required && !parsed.photoPath) {
    throw new ValidationError({ photoPath: 'A visitor photo is required.' });
  }
  if (settings.phone_required && !parsed.visitorPhone) {
    throw new ValidationError({ visitorPhone: 'A phone number is required.' });
  }
  if (parsed.photoPath) {
    await verifyFileAttachment(context, {
      bucket: 'visitor-photos',
      contentTypes: ['image/jpeg', 'image/png'],
      maxBytes: 5 * 1024 * 1024,
      ownerPath: `${societyId}/${parsed.unitId}/visitors`,
      path: parsed.photoPath,
      societyId,
    });
  }
  const entry = await privilegedRpc(
    retryOnceOnDuplicate(() =>
      createVisitorEntryPrivileged<VisitorEntry>({
        p_actor_id: context.userId,
        p_society_id: societyId,
        p_unit_id: parsed.unitId,
        p_guard_id: guardId,
        p_visitor_name: parsed.visitorName,
        p_visitor_phone: parsed.visitorPhone,
        p_purpose: parsed.purpose,
        p_people_count: parsed.peopleCount,
        p_vehicle_no: parsed.vehicleNo,
        p_photo_path: parsed.photoPath,
        p_client_request_id: parsed.clientRequestId,
        p_request_id: requestId,
      }),
    ),
    'Could not create the visitor entry.',
  );
  const blacklisted = parsed.visitorPhone
    ? await rpc<boolean>(
        context,
        'visitor_blacklist_match',
        { p_society_id: societyId, p_phone: parsed.visitorPhone },
        'Could not check the visitor blacklist.',
      )
    : false;
  return { entry, blacklisted };
}

export async function decideVisitor(
  entryId: string,
  approve: boolean,
  requestId: string,
) {
  const { context } = await getContext('visitor:decide', true);
  const parsedId = uuid.safeParse(entryId);
  if (!parsedId.success)
    throw new ValidationError({ entryId: 'Choose a visitor.' });
  return rpc<VisitorEntry>(
    context,
    'visitor_decide',
    {
      p_entry_id: parsedId.data,
      p_approve: approve,
      p_request_id: requestId,
    },
    'Could not record the visitor decision.',
  );
}

export async function overrideVisitor(
  entryId: string,
  reason: string,
  requestId: string,
) {
  const { context } = await getContext('visitor:override', true);
  const guard = await requireIdentifiedGuard();
  const parsedId = uuid.safeParse(entryId);
  const parsedReason = z.string().trim().min(1).max(500).safeParse(reason);
  if (!parsedId.success || !parsedReason.success) {
    throw new ValidationError({
      form: 'Provide a visitor and an override reason.',
    });
  }
  return privilegedRpc(
    overrideVisitorPrivileged<VisitorEntry>({
      p_actor_id: context.userId,
      p_entry_id: parsedId.data,
      p_guard_id: guard.id,
      p_reason: parsedReason.data,
      p_request_id: requestId,
    }),
    'Could not override the visitor request.',
  );
}

export async function checkInVisitor(
  entryId: string,
  requestId: string,
  suppliedGuardId?: string,
) {
  const { context } = await getContext('visitor:check_in', true);
  const guardId = await currentGuardId(context, suppliedGuardId);
  return privilegedRpc(
    checkInVisitorPrivileged<VisitorEntry>({
      p_actor_id: context.userId,
      p_entry_id: entryId,
      p_guard_id: guardId,
      p_request_id: requestId,
    }),
    'Could not check in the visitor.',
  );
}

export async function checkOutVisitor(
  entryId: string,
  requestId: string,
  suppliedGuardId?: string,
) {
  const { context } = await getContext('visitor:check_in', true);
  const guardId = await currentGuardId(context, suppliedGuardId);
  return privilegedRpc(
    checkOutVisitorPrivileged<VisitorEntry>({
      p_actor_id: context.userId,
      p_entry_id: entryId,
      p_guard_id: guardId,
      p_request_id: requestId,
    }),
    'Could not check out the visitor.',
  );
}
