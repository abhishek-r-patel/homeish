// Compose the identified guard briefing without exposing cross-module private rows.
import 'server-only';
import { runDeliveryCustodyPrivileged } from '@/core/privileged';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { createRequestId } from '@/core/errors';
import { gateBriefingSchema } from '@/modules/delivery/schemas/custody';
import { getGuardDutyState } from '@/modules/guards/server/operations';
import { AppError } from '@/core/errors';

export async function getGateShiftBriefing() {
  const context = await buildRequestContext(createRequestId());
  if (!context.societyId || !context.roles.includes('guard')) {
    throw new AppError('FORBIDDEN');
  }
  const state = await getGuardDutyState();
  if (!state.currentGuard) return null;
  const namedAccess =
    state.mode === 'individual' || state.identification === 'pin';
  const result = await runDeliveryCustodyPrivileged('gate_shift_briefing', {
    p_actor_id: context.userId,
    p_society_id: context.societyId,
    p_guard_id: state.currentGuard.id,
    p_named_access: namedAccess,
    p_now: new Date().toISOString(),
  });
  return gateBriefingSchema.parse(result);
}
