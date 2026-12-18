// Resolve the P70 custody state and a verified guard-bound request context.
import 'server-only';
import { AppError } from '../../../core/errors';
import { getGuardDutyState } from '../../guards/server/operations';
import { readGuardDutySessionDigest } from '../../guards/server/session';
import { custodyStateSchema } from '../schemas/custody';
import { getContext, rpc } from './service-helpers';

export async function getDeliveryCustodyState() {
  const { context, societyId } = await getContext('delivery:list');
  return custodyStateSchema.parse(
    await rpc(
      context,
      'delivery_custody_state',
      { p_society_id: societyId },
      'Could not load delivery custody state.',
    ),
  );
}

export async function requireCustodyGuard() {
  const { context, societyId } = await getContext('delivery:desk', true);
  const state = await getGuardDutyState();
  if (!state.currentGuard) throw new AppError('GUARD_NOT_IDENTIFIED');
  return {
    context,
    societyId,
    guard: state.currentGuard,
    namedAccess: state.mode === 'individual' || state.identification === 'pin',
    sessionDigest: await readGuardDutySessionDigest(context),
  };
}
