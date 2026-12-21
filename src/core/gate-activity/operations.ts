// Read source-linked gate facts through the same-society eligibility boundary.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import { AppError, createRequestId } from '../errors';
import { authorizeRequest } from '../permissions/authorize';
import { enforceRateLimit } from '../rate-limit';
import { buildRequestContext } from '../tenancy/request-context';
import { gateEventSchema, gateListInputSchema } from './schemas';

export async function gateContext(
  permission:
    'gate:read' | 'gate:share' | 'gate:flag' | 'gate:manage' | 'gate:report',
  requestId = createRequestId(),
  write = false,
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'core', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit(
      'otherWritesUserMinute',
      context.userId,
      context.requestId,
    );
  }
  return { context, societyId: context.societyId };
}

export async function getGateActivity(input: unknown) {
  const access = await gateContext('gate:read');
  const list = parseModuleInput(gateListInputSchema, input);
  return callModuleRpc(
    access.context,
    'gate_activity_list',
    {
      p_society_id: access.societyId,
      p_unit_id: list.unitId,
      p_from: list.from,
      p_to: list.to,
      p_source_kind: list.sourceKind,
      p_limit: list.limit,
      p_offset: list.offset,
    },
    z.array(gateEventSchema),
    'Could not load gate activity.',
  );
}

export async function recordGateMovement(input: unknown, requestId: string) {
  const access = await gateContext('gate:flag', requestId, true);
  const movement = parseModuleInput(
    z
      .object({
        sourceKind: z.literal('visitor'),
        sourceId: z.uuid(),
        movement: z.enum(['entered', 'exited', 'left_without_entering']),
      })
      .strict(),
    input,
  );
  return callModuleRpc(
    access.context,
    'gate_activity_movement_record',
    {
      p_society_id: access.societyId,
      p_source_kind: movement.sourceKind,
      p_source_id: movement.sourceId,
      p_movement: movement.movement,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The manual gate movement changed. Refresh the visitor.',
  );
}
