// Append gate flags and independent admin decisions without changing source facts.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import {
  gateCorrectionDecisionSchema,
  gateCorrectionInputSchema,
  gateCorrectionSchema,
} from './schemas';
import { gateContext } from './operations';

export async function getGateCorrections(unitId: string | null) {
  const access = await gateContext('gate:read');
  return callModuleRpc(
    access.context,
    'gate_activity_corrections_list',
    {
      p_society_id: access.societyId,
      p_unit_id: unitId,
    },
    z.array(gateCorrectionSchema),
    'Could not load gate corrections.',
  );
}

export async function flagGateActivity(input: unknown, requestId: string) {
  const access = await gateContext('gate:flag', requestId, true);
  const correction = parseModuleInput(gateCorrectionInputSchema, input);
  return callModuleRpc(
    access.context,
    'gate_activity_correction_flag',
    {
      p_society_id: access.societyId,
      p_event_id: correction.eventId,
      p_reason: correction.reason,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The gate event could not be flagged.',
  );
}

export async function decideGateCorrection(input: unknown, requestId: string) {
  const access = await gateContext('gate:manage', requestId, true);
  const correction = parseModuleInput(gateCorrectionDecisionSchema, input);
  await callModuleRpc(
    access.context,
    'gate_activity_correction_decide',
    {
      p_society_id: access.societyId,
      p_correction_id: correction.correctionId,
      p_accept: correction.accept,
      p_resolution: correction.resolution,
      p_expected_version: correction.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The correction changed. Refresh before deciding.',
  );
}
