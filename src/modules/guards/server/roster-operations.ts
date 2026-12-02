// Manage the guard roster, PIN requirements and society gate settings.
import 'server-only';
import { z } from 'zod';
import { ValidationError } from '../../../core/errors';
import { listSocietyMembers } from '@/modules/members/server/operations';
import {
  getGateConfig,
  getGuardContext,
  guardIdSchema,
  parseGuardForm,
  raiseGuardRpcError,
  type GuardRosterItem,
} from './operation-context';

const addGuardSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    membershipId: z.string().uuid().nullable(),
  })
  .strict();
const updateGuardSchema = z
  .object({
    guardId: guardIdSchema,
    name: z.string().trim().min(1).max(80),
    active: z.boolean(),
  })
  .strict();
const setPinSchema = z
  .object({
    guardId: guardIdSchema,
    pin: z.string().regex(/^[0-9]{4,6}$/),
  })
  .strict();
const gateSettingsSchema = z
  .object({
    gateLoginMode: z.enum(['individual', 'shared']),
    guardIdentification: z.enum(['pick_name', 'pin']),
  })
  .strict();

export async function listGuards(): Promise<{
  canManage: boolean;
  gateLoginMode: 'individual' | 'shared';
  guardIdentification: 'pick_name' | 'pin';
  guards: readonly GuardRosterItem[];
  memberships: readonly { id: string; label: string }[];
}> {
  const { context, societyId } = await getGuardContext('guards:read');
  const [rosterResult, config, members] = await Promise.all([
    context.db
      .from('guard_roster')
      .select('id, name, membership_id, active')
      .eq('society_id', societyId)
      .order('name'),
    getGateConfig(context),
    context.roles.includes('admin') || context.roles.includes('committee')
      ? listSocietyMembers()
      : Promise.resolve({ members: [] as const }),
  ]);
  if (rosterResult.error) {
    throw new Error('Could not load the guard roster.', {
      cause: rosterResult.error,
    });
  }
  return {
    canManage: context.roles.includes('admin'),
    gateLoginMode: config.mode,
    guardIdentification: config.identification,
    guards: rosterResult.data,
    memberships: members.members
      .filter(
        (member) =>
          member.status === 'active' && member.roles.includes('guard'),
      )
      .map((member) => ({
        id: member.membership_id,
        label: member.full_name ?? member.email,
      })),
  };
}

export async function addGuard(formData: FormData, requestId: string) {
  const { context, societyId } = await getGuardContext('guards:manage', true);
  const parsed = addGuardSchema.safeParse({
    name: formData.get('name'),
    membershipId: formData.get('membershipId') || null,
  });
  if (!parsed.success) {
    throw new ValidationError(
      Object.fromEntries(
        parsed.error.issues.map((issue) => [
          String(issue.path[0] ?? 'form'),
          issue.message,
        ]),
      ),
    );
  }
  const config = await getGateConfig(context);
  if (
    (config.mode === 'individual' && !parsed.data.membershipId) ||
    (config.mode === 'shared' && parsed.data.membershipId)
  ) {
    throw new ValidationError({
      membershipId:
        config.mode === 'individual'
          ? 'Choose the active guard account.'
          : 'Shared gate guards do not use separate accounts.',
    });
  }
  const guardDb = context.db as unknown as {
    rpc(
      name: string,
      args: Record<string, unknown>,
    ): Promise<{ error: { code?: string; message: string } | null }>;
  };
  const { error } = await guardDb.rpc('admin_add_guard', {
    p_society_id: societyId,
    p_name: parsed.data.name,
    p_membership_id: parsed.data.membershipId,
    p_request_id: requestId,
  });
  raiseGuardRpcError('Could not add the guard.', error);
}

export async function updateGuard(formData: FormData, requestId: string) {
  const { context, societyId } = await getGuardContext('guards:manage', true);
  const parsed = updateGuardSchema.safeParse({
    guardId: formData.get('guardId'),
    name: formData.get('name'),
    active: formData.get('active') === 'on',
  });
  if (!parsed.success) {
    throw new ValidationError({
      form: parsed.error.issues[0]?.message ?? 'Check the guard details.',
    });
  }
  const { error } = await context.db.rpc('admin_update_guard', {
    p_society_id: societyId,
    p_guard_id: parsed.data.guardId,
    p_name: parsed.data.name,
    p_active: parsed.data.active,
    p_request_id: requestId,
  });
  raiseGuardRpcError('Could not update the guard.', error);
}

export async function setGuardPin(formData: FormData, requestId: string) {
  const { context, societyId } = await getGuardContext('guards:manage', true);
  const parsed = parseGuardForm(setPinSchema, formData);
  const config = await getGateConfig(context);
  if (config.mode !== 'shared' || config.identification !== 'pin') {
    throw new ValidationError({
      pin: 'PIN identification is not enabled for this society.',
    });
  }
  const { error } = await context.db.rpc('admin_set_guard_pin', {
    p_society_id: societyId,
    p_guard_id: parsed.guardId,
    p_pin: parsed.pin,
    p_request_id: requestId,
  });
  raiseGuardRpcError('Could not save the guard PIN.', error);
}

export async function updateGateSettings(
  formData: FormData,
  requestId: string,
) {
  const { context, societyId } = await getGuardContext('gate:settings', true);
  const parsed = parseGuardForm(gateSettingsSchema, formData);
  const { error } = await context.db.rpc('admin_update_gate_settings', {
    p_society_id: societyId,
    p_gate_login_mode: parsed.gateLoginMode,
    p_guard_identification: parsed.guardIdentification,
    p_request_id: requestId,
  });
  raiseGuardRpcError('Could not update gate settings.', error);
}
