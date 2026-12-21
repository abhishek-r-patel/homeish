// Validate directory inputs and database rows at the server boundary.
import { z } from 'zod';

const uuid = z.uuid();

export const directoryResidentSchema = z.object({
  membership_id: uuid,
  unit_id: uuid.nullable(),
  full_name: z.string().nullable(),
  unit_number: z.string().nullable(),
  phone: z.string().nullable(),
});

export const directoryFlatPersonSchema = z
  .object({
    membershipId: uuid.nullable(),
    name: z.string().nullable(),
    relationship: z.string(),
    protected: z.boolean(),
  })
  .strict();

export const directoryFlatSchema = z
  .object({
    unit_id: uuid,
    unit_number: z.string(),
    occupancy_label: z.string(),
    people: z.array(directoryFlatPersonSchema),
    non_resident_owners: z.array(directoryFlatPersonSchema),
  })
  .strict();

export const directoryProtectionInputSchema = z
  .object({
    unitId: uuid,
    scopeKind: z.enum(['identity', 'relationship', 'vehicle']),
    subjectType: z.enum(['identity', 'relationship', 'vehicle']),
    vehicleId: uuid.nullable(),
    reasonCategory: z
      .enum(['privacy', 'safety', 'accuracy', 'account', 'other'])
      .nullable(),
    clientRequestId: uuid,
  })
  .strict()
  .refine(
    (input) => (input.scopeKind === 'vehicle') === (input.vehicleId !== null),
    'Choose a vehicle only for a vehicle protection.',
  );

export const directoryProtectionSchema = z
  .object({
    id: uuid,
    unitId: uuid,
    unitNumber: z.string(),
    scopeKind: z.enum(['identity', 'relationship', 'vehicle']),
    vehicleId: uuid.nullable(),
    caseId: uuid,
    status: z.enum(['protected', 'removal_pending', 'removed']),
    reviewOn: z.iso.date(),
    removalOn: z.iso.date().nullable(),
    version: z.number().int().positive(),
  })
  .strict();

export const directoryObjectionInputSchema = z
  .object({
    protectionId: uuid,
    reason: z.string().trim().min(3).max(1000),
    clientRequestId: uuid,
  })
  .strict();

export const directoryProtectionRenewInputSchema = z
  .object({
    protectionId: uuid,
    expectedVersion: z.number().int().positive(),
  })
  .strict();

export const directoryVisibilityRestoreInputSchema = z
  .object({
    unitId: uuid,
    protectionIds: z.array(uuid).min(1).max(10),
    previewFingerprint: z.string().regex(/^[0-9a-f]{32}$/),
    clientRequestId: uuid,
  })
  .strict()
  .refine(
    ({ protectionIds }) => new Set(protectionIds).size === protectionIds.length,
    'Choose each protected field only once.',
  );

export const directoryVisibilityPreviewSchema = z
  .object({
    unitId: uuid,
    unitNumber: z.string(),
    flat: directoryFlatSchema,
    contacts: z.literal('Not shared'),
    vehicles: z.array(
      z.object({
        registrationNumber: z.string(),
        vehicleType: z.enum(['car', 'two_wheeler', 'other']),
      }),
    ),
    protections: z.array(
      z.object({
        id: uuid,
        scopeKind: z.enum(['identity', 'relationship', 'vehicle']),
        reviewOn: z.iso.date(),
        canRestore: z.boolean(),
      }),
    ),
    occupancyStale: z.boolean(),
    fingerprint: z.string().regex(/^[0-9a-f]{32}$/),
  })
  .strict();

export const directoryOccupancyInputSchema = z
  .object({
    unitId: uuid,
    state: z.enum(['vacant', 'occupied', 'not_verified']),
    evidenceReference: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .transform((value) => value || null),
    expectedVersion: z.number().int().nonnegative(),
  })
  .strict();

export const directoryVehicleSettingSchema = z
  .object({
    listVerifiedVehicles: z.boolean(),
    version: z.number().int().nonnegative(),
  })
  .strict();

export const directoryOccupancySchema = z
  .object({
    unitId: uuid,
    state: z.enum(['vacant', 'occupied', 'not_verified']).nullable(),
    confirmedOn: z.iso.date().nullable(),
    expiresOn: z.iso.date().nullable(),
    version: z.number().int().nonnegative(),
  })
  .strict();

export const directoryVehicleSchema = z.object({
  id: uuid,
  unit_id: uuid,
  membership_id: uuid,
  vehicle_type: z.enum(['car', 'two_wheeler', 'other']),
  registration_number: z.string(),
  tag_number: z.string().nullable(),
  status: z.enum(['active', 'inactive']),
  is_verified: z.boolean(),
});

export const directoryEmergencyContactSchema = z.object({
  id: uuid,
  unit_id: uuid,
  membership_id: uuid,
  full_name: z.string(),
  relationship: z.string(),
  phone: z.string(),
});

export const directoryGuardVehicleSchema = z.object({
  vehicle_type: z.enum(['car', 'two_wheeler', 'other']),
  unit_number: z.string(),
});

export const directoryVisibilitySchema = z.object({
  name_visible: z.boolean(),
  unit_visible: z.boolean(),
  phone_visible: z.boolean(),
});

export const directoryHouseholdSchema = z.object({
  unit_id: uuid,
  membership_id: uuid,
  unit_number: z.string(),
});

export const directoryPageInputSchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    limit: z.number().int().min(1).max(100).default(25),
    offset: z.number().int().min(0).max(2_147_483_647).default(0),
  })
  .strict();

export function directoryPageSchema<T extends z.ZodType>(itemSchema: T) {
  return z
    .object({
      items: z.array(itemSchema),
      total: z.number().int().nonnegative(),
      limit: z.number().int().min(1).max(100),
      offset: z.number().int().nonnegative(),
    })
    .refine(
      ({ items, total, limit, offset }) =>
        items.length <= Math.min(limit, Math.max(0, total - offset)),
      { message: 'Directory page items exceed the declared bounds.' },
    );
}

export const directoryVisibilityInputSchema = z
  .object({
    nameVisible: z.boolean(),
    unitVisible: z.boolean(),
    phoneVisible: z.boolean(),
  })
  .strict();

const directoryRegistrationSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .transform((value) => value.replace(/[\s-]/g, '').toUpperCase())
  .pipe(
    z.string().regex(/^[A-Z0-9]{4,16}$/, {
      message: 'Enter a valid vehicle registration number.',
    }),
  );

export const directoryVehicleInputSchema = z
  .object({
    vehicleId: uuid.nullable(),
    unitId: uuid,
    membershipId: uuid.nullable(),
    vehicleType: z.enum(['car', 'two_wheeler', 'other']),
    registrationNumber: directoryRegistrationSchema,
    tagNumber: z
      .string()
      .trim()
      .max(40)
      .transform((value) => value || null)
      .nullable(),
    clientRequestId: uuid,
  })
  .strict();

export const directoryVehicleIdInputSchema = z
  .object({ vehicleId: uuid })
  .strict();

export const directoryVehicleVerificationInputSchema = z
  .object({ vehicleId: uuid, isVerified: z.boolean() })
  .strict();

export const directoryEmergencyContactInputSchema = z
  .object({
    contactId: uuid.nullable(),
    unitId: uuid,
    membershipId: uuid.nullable(),
    fullName: z.string().trim().min(1).max(120),
    relationship: z.string().trim().min(1).max(80),
    phone: z
      .string()
      .trim()
      .regex(/^[+]?[0-9]{10,15}$/),
    clientRequestId: uuid,
  })
  .strict();

export const directoryEmergencyContactIdInputSchema = z
  .object({ contactId: uuid })
  .strict();

export type DirectoryResident = z.infer<typeof directoryResidentSchema>;
export type DirectoryFlat = z.infer<typeof directoryFlatSchema>;
export type DirectoryProtection = z.infer<typeof directoryProtectionSchema>;
export type DirectoryVisibilityPreview = z.infer<
  typeof directoryVisibilityPreviewSchema
>;
export type DirectoryVisibility = z.infer<typeof directoryVisibilitySchema>;
export type DirectoryHousehold = z.infer<typeof directoryHouseholdSchema>;
export type DirectoryPage<T> = {
  items: T[];
  total: number;
  limit: number;
  offset: number;
};
export type DirectoryVehicle = z.infer<typeof directoryVehicleSchema>;
export type DirectoryEmergencyContact = z.infer<
  typeof directoryEmergencyContactSchema
>;
export type DirectoryGuardVehicle = z.infer<typeof directoryGuardVehicleSchema>;
