// Read the same-society directory and authenticated profile for member screens.
import 'server-only';
import { z } from 'zod';
import {
  AppError,
  createRequestId,
  ValidationError,
} from '../../../core/errors';
import { createUserSupabaseClient } from '../../../core/db/server-client';
import {
  getResidentFlatOptions,
  readWorkspacePreferences,
} from '../../../core/home/workspace-operations';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import { getMembershipContext, raiseMemberRpcError } from './operation-context';

export type SocietyMember = {
  membership_id: string;
  user_id: string | null;
  email: string;
  full_name: string | null;
  phone_masked: string | null;
  roles: string[];
  status: string;
  occupant_id: string | null;
  unit_id: string | null;
  unit_number: string | null;
  block_name: string | null;
  relationship: string | null;
  is_primary: boolean | null;
  is_approver: boolean | null;
  occupant_status: string | null;
};

export async function listSocietyMembers(): Promise<{
  canManage: boolean;
  members: readonly SocietyMember[];
  units: readonly {
    id: string;
    number: string;
    block_id: string | null;
  }[];
}> {
  const { context, societyId } = await getMembershipContext('membership:read');
  const [membersResult, unitsResult] = await Promise.all([
    context.db.rpc('list_society_members', { p_society_id: societyId }),
    context.db
      .from('units')
      .select('id, number, block_id')
      .eq('society_id', societyId)
      .eq('active', true)
      .order('number'),
  ]);
  if (membersResult.error) {
    raiseMemberRpcError('Could not load society members.', membersResult.error);
  }
  if (!membersResult.data) {
    throw new Error('Society member query returned no result.');
  }
  if (unitsResult.error) {
    throw new Error('Could not load society units.', {
      cause: unitsResult.error,
    });
  }
  return {
    canManage: context.roles.includes('admin'),
    members: membersResult.data,
    units: unitsResult.data,
  };
}

const profileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Enter your full name.')
      .max(120, 'Full name must be 120 characters or fewer.'),
    phone: z
      .string()
      .trim()
      .transform((value) => value || null)
      .refine((value) => value === null || /^\+?[0-9]{10,15}$/.test(value), {
        message: 'Enter a phone number with 10 to 15 digits.',
      }),
    fontPreference: z.enum(['manrope_sora', 'device_default'], {
      error: 'Choose a supported font preference.',
    }),
  })
  .strict();

export async function getProfile() {
  const context = await buildRequestContext(createRequestId());
  const { data, error } = await context.db
    .from('profiles')
    .select('email, full_name, phone, font_preference, language_preference')
    .eq('id', context.userId)
    .single();
  if (error) throw new Error('Could not load your profile.', { cause: error });
  const workspacePreferences = await readWorkspacePreferences(context);
  const residentFlats =
    context.roles.includes('resident') && context.societyId
      ? await getResidentFlatOptions(context, context.societyId)
      : [];
  const placeOptions = [
    ...(context.roles.includes('resident')
      ? [{ value: 'home' as const, label: 'My Home' }]
      : []),
    ...(context.roles.some((role) => role === 'admin' || role === 'committee')
      ? [{ value: 'work' as const, label: 'Managing Body' }]
      : []),
    ...(context.roles.includes('guard')
      ? [{ value: 'gate' as const, label: 'Gate Desk' }]
      : []),
    ...(context.roles.includes('hk_supervisor')
      ? [{ value: 'housekeeping' as const, label: 'Housekeeping' }]
      : []),
  ];
  return {
    ...data,
    isHindiEnabled: context.isHindiEnabled,
    startingPlace: workspacePreferences.startingPlace,
    residentFlats,
    residentAllFlats: residentFlats.some((option) => option.all_flats),
    placeOptions,
    hasMultiplePlaces: placeOptions.length > 1,
  };
}

export async function updateLanguagePreference(
  input: unknown,
  requestId: string,
): Promise<void> {
  const parsed = z.enum(['en', 'hi']).safeParse(input);
  if (!parsed.success) {
    throw new ValidationError({ language: 'Choose English or Hindi.' });
  }
  const context = await buildRequestContext(requestId);
  const { data, error } = await context.db
    .from('profiles')
    .update({ language_preference: parsed.data })
    .eq('id', context.userId)
    .select('id')
    .maybeSingle();
  if (error) {
    if (error.code === '23514') {
      throw new ValidationError({ language: 'Choose English or Hindi.' });
    }
    throw new Error('Could not save the language preference.', {
      cause: error,
    });
  }
  if (!data) throw new AppError('UNAUTHENTICATED');
}

export async function getSavedFontPreference(): Promise<
  'manrope_sora' | 'device_default' | null
> {
  const { client } = await createUserSupabaseClient();
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) {
    if (
      authError.name === 'AuthSessionMissingError' ||
      authError.status === 401
    ) {
      return null;
    }
    throw new Error('Could not verify the current account.', {
      cause: authError,
    });
  }
  if (!authData.user) return null;
  const { data, error } = await client
    .from('profiles')
    .select('font_preference')
    .eq('id', authData.user.id)
    .maybeSingle();
  if (error) {
    throw new Error('Could not load the saved font preference.', {
      cause: error,
    });
  }
  if (!data) return null;
  if (
    data.font_preference !== 'manrope_sora' &&
    data.font_preference !== 'device_default'
  ) {
    throw new Error('The saved font preference is unsupported.');
  }
  return data.font_preference;
}

export async function updateProfile(formData: FormData) {
  const context = await buildRequestContext(createRequestId());
  const parsed = profileSchema.safeParse({
    fullName: formData.get('fullName'),
    phone: formData.get('phone'),
    fontPreference: formData.get('fontPreference'),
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
  const { error } = await context.db
    .from('profiles')
    .update({
      full_name: parsed.data.fullName,
      phone: parsed.data.phone,
      font_preference: parsed.data.fontPreference,
    })
    .eq('id', context.userId);
  if (error) {
    if (error.code === '23514') {
      throw new ValidationError({ phone: 'Enter a valid phone number.' });
    }
    throw new Error('Could not update your profile.', { cause: error });
  }
}
