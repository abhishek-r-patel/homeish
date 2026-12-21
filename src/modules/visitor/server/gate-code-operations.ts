// Validate and check in pre-approved Visitor codes at the gate.
import 'server-only';
import { AppError, ValidationError } from '../../../core/errors';
import {
  checkInPreApprovedVisitorPrivileged,
  validateVisitorCodePrivileged,
} from '../../../core/privileged';
import { enforceRateLimit } from '../../../core/rate-limit';
import { requireIdentifiedGuard } from '../../guards/server/operations';
import { codeSchema, type VisitorEntry } from '../schemas/visitor';
import { getContext, currentGuardId, privilegedRpc } from './service-helpers';

export async function validateVisitorCode(code: string) {
  const { context, societyId } = await getContext('visitor:list');
  await currentGuardId(context);
  const parsedCode = codeSchema.safeParse(code);
  if (!parsedCode.success) {
    return { reason: 'invalid' as const };
  }
  await enforceRateLimit(
    'visitorPreApprovalGuardFailures',
    context.userId,
    context.requestId,
  );
  await enforceRateLimit(
    'visitorPreApprovalSocietyFailures',
    societyId,
    context.requestId,
  );
  const result = await privilegedRpc(
    validateVisitorCodePrivileged<
      {
        reason:
          | 'valid'
          | 'invalid'
          | 'expired'
          | 'already_used'
          | 'permit_unavailable';
        visitor_name: string | null;
        unit_id: string | null;
        valid_from: string | null;
        valid_to: string | null;
        vehicle_no: string | null;
        approval_id: string | null;
      }[]
    >({
      p_actor_id: context.userId,
      p_society_id: societyId,
      p_code: parsedCode.data,
      p_request_id: context.requestId,
    }),
    'Could not validate the visitor code.',
  );
  const approval = result[0];
  if (!approval) return { reason: 'invalid' as const };
  if (approval.reason !== 'valid' || !approval.unit_id) return approval;

  const [
    { data: unit, error: unitError },
    { data: society, error: societyError },
  ] = await Promise.all([
    context.db
      .from('units')
      .select('number, block_id')
      .eq('id', approval.unit_id)
      .eq('society_id', societyId)
      .maybeSingle(),
    context.db
      .from('societies')
      .select('timezone')
      .eq('id', societyId)
      .single(),
  ]);
  if (unitError) {
    throw new Error('Could not load the pre-approval unit.', {
      cause: unitError,
    });
  }
  if (societyError) {
    throw new Error('Could not load the society time zone.', {
      cause: societyError,
    });
  }
  if (!unit) throw new AppError('NOT_FOUND');
  let unitLabel = unit.number;
  if (unit.block_id) {
    const { data: block, error: blockError } = await context.db
      .from('blocks')
      .select('name')
      .eq('id', unit.block_id)
      .eq('society_id', societyId)
      .single();
    if (blockError) {
      throw new Error('Could not load the pre-approval block.', {
        cause: blockError,
      });
    }
    unitLabel = `${block.name} · ${unit.number}`;
  }
  return { ...approval, unit_label: unitLabel, timezone: society.timezone };
}

export async function checkInPreApprovedVisitor(
  code: string,
  requestId: string,
) {
  const { context, societyId } = await getContext('visitor:check_in', true);
  const guard = await requireIdentifiedGuard();
  const parsedCode = codeSchema.safeParse(code);
  if (!parsedCode.success)
    throw new ValidationError({ code: 'Enter a 6-digit code.' });
  await enforceRateLimit(
    'visitorPreApprovalGuardFailures',
    context.userId,
    context.requestId,
  );
  await enforceRateLimit(
    'visitorPreApprovalSocietyFailures',
    societyId,
    context.requestId,
  );
  return privilegedRpc(
    checkInPreApprovedVisitorPrivileged<VisitorEntry>({
      p_actor_id: context.userId,
      p_society_id: societyId,
      p_code: parsedCode.data,
      p_guard_id: guard.id,
      p_request_id: requestId,
    }),
    'Could not check in the pre-approved visitor.',
  );
}
