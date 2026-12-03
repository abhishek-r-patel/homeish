// Resolve guard duty and gate contacts while protecting shared-gate sessions.
import 'server-only';
import { z } from 'zod';
import { AppError, ValidationError } from '../../../core/errors';
import { readGuardDutyCookie, setGuardDutyCookie } from './session';
import { gateContactsSchema, type GateContact } from './gate-contacts';
import {
  getGateConfig,
  getGuardContext,
  guardIdSchema,
  raiseGuardRpcError,
  type GuardDutyState,
} from './operation-context';

export async function getGuardDutyState(): Promise<GuardDutyState> {
  const { context, societyId } = await getGuardContext('guards:read');
  const config = await getGateConfig(context);
  const rosterResult = await context.db
    .from('guard_roster')
    .select('id, name')
    .eq('society_id', societyId)
    .eq('active', true)
    .order('name');
  if (rosterResult.error) {
    throw new Error('Could not load active guards.', {
      cause: rosterResult.error,
    });
  }
  if (config.mode === 'individual') {
    const { data, error } = await context.db.rpc('guard_identify', {
      p_society_id: societyId,
    });
    raiseGuardRpcError('Could not identify the signed-in guard.', error);
    const resolved = data?.[0];
    return {
      mode: config.mode,
      identification: config.identification,
      currentGuard:
        resolved?.guard_id && resolved.guard_name
          ? { id: resolved.guard_id, name: resolved.guard_name }
          : null,
      guards: rosterResult.data,
      languagePreference: context.languagePreference,
      isHindiEnabled: context.isHindiEnabled,
    };
  }
  const guardId = await readGuardDutyCookie(context);
  const currentGuard = guardId
    ? (rosterResult.data.find(({ id }) => id === guardId) ?? null)
    : null;
  return {
    mode: config.mode,
    identification: config.identification,
    currentGuard,
    guards: rosterResult.data,
    languagePreference: context.languagePreference,
    isHindiEnabled: context.isHindiEnabled,
  };
}

export async function identifyGuard(input: unknown) {
  const parsed = z
    .object({
      guardId: guardIdSchema,
      pin: z.string().max(6).optional(),
    })
    .strict()
    .safeParse(input);
  if (!parsed.success) {
    throw new ValidationError({ form: 'Choose a guard to identify.' });
  }
  const { context, societyId } = await getGuardContext('guard:identify', true);
  const { data, error } = await context.db.rpc('guard_identify', {
    p_society_id: societyId,
    p_guard_id: parsed.data.guardId,
    p_pin: parsed.data.pin,
  });
  raiseGuardRpcError('Could not identify the guard.', error);
  const result = data?.[0];
  if (result?.locked) {
    throw new AppError('RATE_LIMITED', {
      retryAfterSeconds: result.retry_after_seconds ?? 900,
    });
  }
  if (!result?.guard_id) {
    throw new AppError('UNAUTHENTICATED', {
      message: 'The guard name or PIN is not correct.',
    });
  }
  await setGuardDutyCookie(context, result.guard_id);
  return { name: result.guard_name };
}

export async function requireIdentifiedGuard(): Promise<{
  id: string;
  name: string;
}> {
  const state = await getGuardDutyState();
  if (!state.currentGuard) throw new AppError('GUARD_NOT_IDENTIFIED');
  return state.currentGuard;
}

function parseGateContacts(input: unknown): GateContact[] {
  const result = gateContactsSchema.safeParse(input);
  if (!result.success) {
    throw new ValidationError({ form: 'The gate contacts are invalid.' });
  }
  return result.data.toSorted(
    (left, right) => left.sort_order - right.sort_order,
  );
}

export async function listGateContacts(): Promise<GateContact[]> {
  const { context, societyId } = await getGuardContext('gate_contacts:read');
  const { data, error } = await context.db.rpc('society_gate_contacts_get', {
    p_society_id: societyId,
  });
  raiseGuardRpcError('Could not load the gate contacts.', error);
  return parseGateContacts(data);
}

export async function saveGateContacts(
  input: unknown,
  requestId: string,
): Promise<GateContact[]> {
  const { context, societyId } = await getGuardContext(
    'gate_contacts:manage',
    true,
  );
  const parsed = parseGateContacts(input);
  const { data, error } = await context.db.rpc('society_gate_contacts_save', {
    p_society_id: societyId,
    p_contacts: parsed.map(({ label, phone }) => ({ label, phone })),
    p_request_id: requestId,
  });
  raiseGuardRpcError('Could not save the gate contacts.', error);
  return parseGateContacts(data);
}
