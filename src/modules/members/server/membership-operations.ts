// Enforce tenant-scoped member invitations, roles and registration decisions.
import 'server-only';
import { z } from 'zod';
import { AppError, ValidationError } from '../../../core/errors';
import { invokeUntypedRpc } from '../../../core/db/untyped-rpc';
import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';
import { MAX_RESIDENT_CSV_BYTES, parseResidentsCsv } from './residents-csv';
import {
  getMembershipContext,
  memberRoleSchema,
  parseMemberForm,
  parseMemberRoles,
  raiseMemberRpcError,
} from './operation-context';

const invitationSchema = z
  .object({
    email: z.email().max(254),
    roles: z.array(memberRoleSchema).min(1),
    unitId: z.uuid(),
    relationship: z.enum(['owner', 'tenant', 'family']),
    isPrimary: z.boolean(),
    isApprover: z.boolean(),
  })
  .strict()
  .refine((value) => !value.isPrimary || value.relationship !== 'family', {
    message: 'A family occupant cannot be the primary resident.',
    path: ['isPrimary'],
  })
  .refine((value) => value.roles.includes('resident'), {
    message: 'An invitation to a unit must include the resident role.',
    path: ['roles'],
  });

const memberRolesSchema = z
  .object({
    membershipId: z.uuid(),
    roles: z.array(memberRoleSchema).min(1),
  })
  .strict();
const membershipIdSchema = z.object({ membershipId: z.uuid() }).strict();
const registrationDecisionSchema = z
  .object({
    membershipId: z.uuid(),
    reason: z.string().trim().max(200).optional(),
  })
  .strict();

async function loadResidentImportContext() {
  const { context, societyId } =
    await getMembershipContext('membership:manage');
  const [unitsResult, blocksResult, membersResult] = await Promise.all([
    context.db
      .from('units')
      .select('id, number, block_id')
      .eq('society_id', societyId)
      .eq('active', true),
    context.db
      .from('blocks')
      .select('id, name')
      .eq('society_id', societyId)
      .eq('active', true),
    context.db.rpc('list_society_members', { p_society_id: societyId }),
  ]);
  if (unitsResult.error) {
    throw new Error('Could not load active units for the import.', {
      cause: unitsResult.error,
    });
  }
  if (blocksResult.error) {
    throw new Error('Could not load active blocks for the import.', {
      cause: blocksResult.error,
    });
  }
  if (membersResult.error) {
    raiseMemberRpcError(
      'Could not check existing member invitations.',
      membersResult.error,
    );
  }
  if (!membersResult.data) {
    throw new Error('Member import validation returned no result.');
  }
  return {
    context,
    societyId,
    units: unitsResult.data,
    blocks: blocksResult.data,
    existingEmails: membersResult.data.map(({ email }) => email),
  };
}

export async function inviteResident(formData: FormData, requestId: string) {
  const { context, societyId } = await getMembershipContext(
    'membership:manage',
    true,
  );
  const parsed = invitationSchema.safeParse({
    email: formData.get('email'),
    roles: parseMemberRoles(formData.getAll('roles')),
    unitId: formData.get('unitId'),
    relationship: formData.get('relationship'),
    isPrimary: formData.get('isPrimary') === 'on',
    isApprover: formData.get('isApprover') === 'on',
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
  const { error } = await context.db.rpc('create_member_invitation', {
    p_society_id: societyId,
    p_email: parsed.data.email,
    p_roles: parsed.data.roles,
    p_unit_id: parsed.data.unitId,
    p_relationship: parsed.data.relationship,
    p_is_primary: parsed.data.isPrimary,
    p_is_approver: parsed.data.isApprover,
    p_request_id: requestId,
  });
  raiseMemberRpcError('Could not invite the resident.', error);
}

export async function previewResidentsImport(csv: string) {
  if (typeof csv !== 'string') {
    throw new ValidationError({ file: 'Choose a CSV file to preview.' });
  }
  if (new TextEncoder().encode(csv).byteLength > MAX_RESIDENT_CSV_BYTES) {
    return parseResidentsCsv(csv, [], [], []);
  }
  const { units, blocks, existingEmails } = await loadResidentImportContext();
  return parseResidentsCsv(csv, units, blocks, existingEmails);
}

export async function confirmResidentsImport(
  csv: string,
  requestId: string,
): Promise<string> {
  if (typeof csv !== 'string') {
    throw new ValidationError({ file: 'Choose a CSV file to import.' });
  }
  const { context, societyId, units, blocks, existingEmails } =
    await loadResidentImportContext();
  const preview = parseResidentsCsv(csv, units, blocks, existingEmails);
  if (preview.issues.length || !preview.rows.length) {
    throw new ValidationError({
      file:
        preview.issues[0]?.message ??
        'The CSV does not contain any valid resident rows.',
    });
  }
  const { data, error } = await context.db.rpc('create_resident_import_job', {
    p_society_id: societyId,
    p_rows: preview.rows,
    p_request_id: requestId,
  });
  raiseMemberRpcError('Could not import residents.', error);
  if (!data)
    throw new Error('Resident import did not return a job identifier.');
  return data;
}

export async function changeMemberRoles(formData: FormData, requestId: string) {
  const { context, societyId } = await getMembershipContext(
    'membership:manage',
    true,
  );
  const parsed = memberRolesSchema.safeParse({
    membershipId: formData.get('membershipId'),
    roles: parseMemberRoles(formData.getAll('roles')),
  });
  if (!parsed.success) {
    throw new ValidationError({
      form: parsed.error.issues[0]?.message ?? 'Choose valid roles.',
    });
  }
  const { error } = await context.db.rpc('change_member_roles', {
    p_society_id: societyId,
    p_membership_id: parsed.data.membershipId,
    p_roles: parsed.data.roles,
    p_request_id: requestId,
  });
  raiseMemberRpcError('Could not update member roles.', error);
}

export async function deactivateMember(formData: FormData, requestId: string) {
  const { context, societyId } = await getMembershipContext(
    'membership:manage',
    true,
  );
  const parsed = parseMemberForm(membershipIdSchema, formData);
  const { error } = await context.db.rpc('deactivate_member', {
    p_society_id: societyId,
    p_membership_id: parsed.membershipId,
    p_request_id: requestId,
  });
  raiseMemberRpcError('Could not deactivate this member.', error);
}

async function decideSocietyRegistration(
  formData: FormData,
  requestId: string,
  decision: 'approve' | 'reject',
) {
  const { context, societyId } = await getMembershipContext(
    'membership:manage',
    true,
  );
  const parsed = parseMemberForm(registrationDecisionSchema, formData);
  try {
    await invokeUntypedRpc<void>(
      context.db,
      decision === 'approve'
        ? 'approve_society_registration'
        : 'reject_society_registration',
      {
        p_society_id: societyId,
        p_membership_id: parsed.membershipId,
        ...(decision === 'reject' ? { p_reason: parsed.reason ?? null } : {}),
        p_request_id: requestId,
      },
    );
  } catch (error) {
    const cause =
      error instanceof Error && typeof error.cause === 'object' && error.cause
        ? (error.cause as { code?: string })
        : null;
    if (cause?.code === '42501') throw new AppError('FORBIDDEN');
    if (cause?.code === 'P0002') throw new AppError('NOT_FOUND');
    if (cause?.code === '23505' || cause?.code === '23514') {
      throw new AppError('CONFLICT', {
        reason: 'invalid_state',
        message:
          'This registration cannot be approved while the unit has another primary resident.',
      });
    }
    if (cause?.code === '22023') {
      throw new ValidationError({
        reason: 'Enter a reason of 200 characters or fewer.',
      });
    }
    throw new Error('Could not update the registration decision.', {
      cause: error,
    });
  }
  await sendNotificationPushesForRequest(requestId);
}

export async function approveSocietyRegistration(
  formData: FormData,
  requestId: string,
) {
  await decideSocietyRegistration(formData, requestId, 'approve');
}

export async function rejectSocietyRegistration(
  formData: FormData,
  requestId: string,
) {
  await decideSocietyRegistration(formData, requestId, 'reject');
}
