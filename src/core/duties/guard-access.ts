// Unlock and relock P69 Duty access with the current identified shared guard.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import { createRequestId } from '../errors';
import { authorizeRequest } from '../permissions/authorize';
import { buildRequestContext } from '../tenancy/request-context';
import { requireIdentifiedGuard } from '../../modules/guards/server/operations';
import { dutyGuardUnlockInputSchema } from './schemas';

const unlockResultSchema = z
  .object({
    id: z.string().uuid(),
    expires_at: z.string().datetime({ offset: true }),
    replayed: z.boolean(),
  })
  .strict();

export async function unlockDutyGuardAccess(
  input: unknown,
  requestId = createRequestId(),
) {
  const values = parseModuleInput(dutyGuardUnlockInputSchema, input);
  const guard = await requireIdentifiedGuard();
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:work',
  });
  return callModuleRpc(
    context,
    'duties_guard_unlock',
    {
      p_society_id: context.societyId,
      p_roster_id: guard.id,
      p_pin: values.pin,
      p_request_id: context.requestId,
    },
    unlockResultSchema,
    'Could not unlock Duties. Check the PIN and try again.',
  );
}

export async function lockDutyGuardAccess(requestId = createRequestId()) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:work',
  });
  return callModuleRpc(
    context,
    'duties_guard_lock',
    { p_society_id: context.societyId },
    z.boolean(),
    'Could not lock Duties. Refresh the page and try again.',
  );
}
