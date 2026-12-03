// Validate society-profile values and derive completion state.
import { z } from 'zod';
import {
  PROFILE_COOPERATIVE_KEYS,
  PROFILE_EDITABLE_FIELDS,
  PROFILE_FIELDS,
  PROFILE_REQUIRED_KEYS,
  SOCIETY_TYPES,
  type ProfileField,
  type ProfileSectionKey,
} from './profile-validation';
import { version } from './validation-shared';

export type ProfileFieldState =
  'filled' | 'missing' | 'optional' | 'not_applicable';
export const PROFILE_FIELD_STATE_LABELS: Readonly<
  Record<ProfileFieldState, string>
> = {
  filled: 'Filled',
  missing: 'Missing',
  optional: 'Optional',
  not_applicable: 'Not applicable',
};

export type ProfileValue = string | number | null;

function hasValue(value: ProfileValue | undefined) {
  return value !== null && value !== undefined && String(value).trim() !== '';
}

/** Mirrors the database checklist rule; advisory only and never blocks a save. */
export function profileFieldState(
  key: string,
  values: Readonly<Record<string, ProfileValue | undefined>>,
): ProfileFieldState {
  if (hasValue(values[key])) return 'filled';
  if ((PROFILE_REQUIRED_KEYS as readonly string[]).includes(key))
    return 'missing';
  if ((PROFILE_COOPERATIVE_KEYS as readonly string[]).includes(key))
    return values.society_type === 'cooperative_housing_society'
      ? 'missing'
      : 'not_applicable';
  return 'optional';
}

export function profileSectionCompletion(
  section: ProfileSectionKey,
  values: Readonly<Record<string, ProfileValue | undefined>>,
  visibleKeys?: ReadonlySet<string>,
) {
  const states = PROFILE_FIELDS.filter(
    (field) =>
      field.section === section && (!visibleKeys || visibleKeys.has(field.key)),
  ).map((field) => profileFieldState(field.key, values));
  return {
    filled: states.filter((state) => state === 'filled').length,
    total: states.length,
    requiredMissing: states.filter((state) => state === 'missing').length,
  };
}

function profileValueSchema(field: ProfileField) {
  return z
    .union([z.string(), z.null()])
    .transform((value) => {
      if (value === null) return null;
      let clean = value.trim();
      if (field.uppercase) clean = clean.replace(/\s/g, '').toUpperCase();
      if (field.key.endsWith('_mobile')) clean = clean.replace(/[\s-]/g, '');
      return clean === '' ? null : clean;
    })
    .superRefine((value, context) => {
      if (value === null) return;
      const fail = (message: string) =>
        context.addIssue({ code: 'custom', message });
      const label = field.label.toLowerCase();
      if (field.kind === 'date') {
        if (!z.iso.date().safeParse(value).success)
          fail(`Enter a valid ${label}.`);
        return;
      }
      if (field.kind === 'society_type') {
        if (!(SOCIETY_TYPES as readonly string[]).includes(value))
          fail('Choose a society type.');
        return;
      }
      if (
        field.kind === 'integer' ||
        field.kind === 'month' ||
        field.kind === 'decimal'
      ) {
        const pattern =
          field.kind === 'decimal' ? /^\d+(\.\d{1,2})?$/ : /^\d+$/;
        const number = Number(value);
        if (
          !pattern.test(value) ||
          number < (field.min ?? 0) ||
          number > (field.max ?? Number.MAX_SAFE_INTEGER)
        )
          fail(`Enter a valid ${label}.`);
        return;
      }
      if (field.max && value.length > field.max)
        fail(`Keep the ${label} within ${field.max} characters.`);
      else if (field.pattern && !field.pattern.test(value))
        fail(field.patternMessage ?? `Enter a valid ${label}.`);
    });
}

export const societyProfileValuesSchema = z
  .object(
    Object.fromEntries(
      PROFILE_EDITABLE_FIELDS.map((field) => [
        field.key,
        profileValueSchema(field),
      ]),
    ) as Record<string, ReturnType<typeof profileValueSchema>>,
  )
  .strict();

export const societyProfileSaveInputSchema = z
  .object({
    values: societyProfileValuesSchema,
    expectedVersion: version.nullable(),
  })
  .strict();
export type SocietyProfileSaveInput = z.infer<
  typeof societyProfileSaveInputSchema
>;

const profileValue = z.union([z.string(), z.number(), z.null()]);
export const societyProfileSchema = z.object({
  society: z.object({
    name: z.string().nullable(),
    address: z.string().nullable(),
    city: z.string().nullable(),
    contact_email: z.string().nullable(),
    contact_phone: z.string().nullable(),
  }),
  profile: z.record(z.string(), profileValue),
  restricted_visible: z.boolean(),
  can_manage: z.boolean(),
  version: version.nullable(),
  updated_at: z.string().nullable(),
  updated_by_name: z.string().nullable(),
  completeness: z.object({
    required_fields: z.array(z.string()),
    missing_fields: z.array(z.string()),
    required_count: z.number().int().min(0),
    filled_count: z.number().int().min(0),
  }),
});
export type SocietyProfileView = z.infer<typeof societyProfileSchema>;

export function profileValues(view: SocietyProfileView) {
  return { ...view.society, ...view.profile } as Readonly<
    Record<string, ProfileValue | undefined>
  >;
}

// Capability adoption ----------------------------------------------------------
