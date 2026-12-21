// Validate recurring exclusive amenity slots, fee snapshots and resident booking requests.
import { z } from 'zod';
import {
  nonnegativeRupeesSchema,
  rupeesSchema,
} from '@/modules/billing/schemas/validation';
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a valid local time.');
const timestamp = z.iso.datetime({ offset: true });
export const amenityMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const AMENITY_CALENDAR_IDENTITIES = [
  'availability_only',
  'booker_name',
  'booker_name_and_unit',
] as const;
export const amenityCalendarIdentitySchema = z.enum(
  AMENITY_CALENDAR_IDENTITIES,
);
export const DEFAULT_AMENITY_SETTINGS = {
  resident_calendar_identity: 'availability_only',
  deposit_confirmation_policy: 'per_amenity',
  equipment_hire_enabled: false,
  damage_mode: 'deposit_first',
} as const;
export const AMENITY_ACCESSIBILITY_FEATURES = [
  'wheelchair_access',
  'accessible_toilet',
  'lift_access',
  'step_free_route',
  'hearing_loop',
  'accessible_parking',
  'quiet_space',
] as const;
export const amenityAccessibilityFeatureSchema = z.enum(
  AMENITY_ACCESSIBILITY_FEATURES,
);
export const amenityAccessibilityFilterSchema = z
  .array(amenityAccessibilityFeatureSchema)
  .max(AMENITY_ACCESSIBILITY_FEATURES.length);
export const amenityCapacityInputSchema = z
  .object({
    amenityId: z.uuid(),
    parentAmenityId: z.uuid().nullable(),
    bookingMode: z.enum(['exclusive', 'shared']),
    setupMinutes: z.number().int().min(0).max(1440),
    cleanupMinutes: z.number().int().min(0).max(1440),
    leadMinutes: z.number().int().min(0).max(10080),
    horizonDays: z.number().int().min(1).max(730).nullable(),
    dailyLimit: z.number().int().min(1).max(30).nullable(),
    rollingLimit: z.number().int().min(1).max(100).nullable(),
    weeklyPeakLimit: z.number().int().min(1).max(100).nullable(),
    guestCapacity: z.number().int().min(0).max(10000),
    accessibilityFeatures: z.array(amenityAccessibilityFeatureSchema).max(20),
    expectedUpdatedAt: timestamp,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.parentAmenityId === value.amenityId) {
      context.addIssue({
        code: 'custom',
        path: ['parentAmenityId'],
        message: 'A space cannot be its own whole-space parent.',
      });
    }
    if (
      new Set(value.accessibilityFeatures).size !==
      value.accessibilityFeatures.length
    ) {
      context.addIssue({
        code: 'custom',
        path: ['accessibilityFeatures'],
        message: 'Select each accessibility feature once.',
      });
    }
  });
export const amenityCapacitySettingsSchema = z.object({
  can_manage: z.boolean(),
  equipment_hire_enabled: z.boolean(),
  damage_mode: z.enum(['deposit_first', 'full_fine']),
  amenities: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      capacity: z.number().int().positive(),
      guest_capacity: z.number().int().min(0).max(10000),
      parent_amenity_id: z.uuid().nullable(),
      booking_mode: z.enum(['exclusive', 'shared']),
      setup_minutes: z.number().int().min(0),
      cleanup_minutes: z.number().int().min(0),
      lead_minutes: z.number().int().min(0),
      horizon_days: z.number().int().nullable(),
      daily_limit: z.number().int().nullable(),
      rolling_limit: z.number().int().nullable(),
      weekly_peak_limit: z.number().int().nullable(),
      accessibility_features: z.array(amenityAccessibilityFeatureSchema),
      updated_at: timestamp,
    }),
  ),
});
export const amenityFacilitySettingsInputSchema = z
  .object({
    equipmentHireEnabled: z.boolean(),
    damageMode: z.enum(['deposit_first', 'full_fine']),
  })
  .strict();
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
export const amenityClosurePreviewInputSchema = z
  .object({
    amenityId: z.uuid(),
    startsLocal: localDateTime,
    endsLocal: localDateTime,
  })
  .strict()
  .refine(
    (value) => value.endsLocal > value.startsLocal,
    'The closure must end after it starts.',
  );
export const amenityClosureSaveInputSchema = z
  .object({
    amenityId: z.uuid(),
    startsLocal: localDateTime,
    endsLocal: localDateTime,
    closureKind: z.enum(['planned', 'emergency']),
    reason: z.string().trim().min(5).max(500),
    confirmedNoConflicts: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (value) => value.endsLocal > value.startsLocal,
    'The closure must end after it starts.',
  );
export type AmenityCapacitySettings = z.infer<
  typeof amenityCapacitySettingsSchema
>;
export const amenitySettingsSchema = z
  .object({
    resident_calendar_identity: amenityCalendarIdentitySchema.optional(),
    deposit_confirmation_policy: z
      .enum(['per_amenity', 'immediate'])
      .optional(),
    equipment_hire_enabled: z.boolean().optional(),
    damage_mode: z.enum(['deposit_first', 'full_fine']).optional(),
  })
  .strict();
export const amenityCalendarVisibilityInputSchema = z
  .object({ identity: amenityCalendarIdentitySchema })
  .strict();

export const recurringSlotSchema = z
  .object({ weekday: z.number().int().min(0).max(6), start: time, end: time })
  .strict()
  .refine(
    (v) => v.end > v.start,
    'A slot must end after it starts on the same day.',
  );
export const amenityInputSchema = z
  .object({
    amenityId: z.uuid().nullable(),
    name: z.string().trim().min(1).max(120),
    capacity: z.number().int().min(1).max(10000),
    feeRupees: nonnegativeRupeesSchema,
    depositRupees: nonnegativeRupeesSchema,
    depositRequired: z.boolean(),
    rules: z.string().trim().max(5000),
    active: z.boolean(),
    slots: z.array(recurringSlotSchema).min(1).max(100),
    expectedUpdatedAt: timestamp.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if ((v.amenityId === null) !== (v.expectedUpdatedAt === null))
      ctx.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the amenity before editing.',
      });
    for (let i = 0; i < v.slots.length; i++)
      for (let j = i + 1; j < v.slots.length; j++) {
        const a = v.slots[i]!;
        const b = v.slots[j]!;
        if (a.weekday === b.weekday && a.start < b.end && b.start < a.end) {
          ctx.addIssue({
            code: 'custom',
            path: ['slots'],
            message: 'Recurring slots on the same weekday must not overlap.',
          });
          return;
        }
      }
  });
export const amenityBookingInputSchema = z
  .object({
    amenityId: z.uuid(),
    slotId: z.uuid(),
    date: z.iso.date(),
    unitId: z.uuid(),
    guestCount: z.number().int().min(1).max(10000),
    rulesAccepted: z.boolean(),
    expectedUpdatedAt: timestamp,
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenitySeriesInputSchema = z
  .object({
    amenityId: z.uuid(),
    slotId: z.uuid(),
    unitId: z.uuid(),
    pattern: z.enum([
      'single_dates',
      'weekly',
      'alternate_weekly',
      'monthly_day',
      'monthly_weekday',
      'programme',
    ]),
    guestCount: z.number().int().min(1).max(10000),
    rulesAccepted: z.boolean(),
    dates: z.array(z.iso.date()).min(1).max(52),
    expectedUpdatedAt: timestamp,
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (new Set(value.dates).size !== value.dates.length) {
      context.addIssue({
        code: 'custom',
        path: ['dates'],
        message: 'Select each calendar date once.',
      });
    }
  });
export const amenitySeriesDateChangeInputSchema = z
  .object({
    seriesDateId: z.uuid(),
    action: z.enum(['skip', 'cancel', 'move']),
    newDate: z.iso.date().nullable(),
    reason: z.string().trim().max(500).nullable(),
    expectedVersion: z.number().int().min(1),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.action === 'move' && value.newDate === null) {
      context.addIssue({
        code: 'custom',
        path: ['newDate'],
        message: 'Choose the new date.',
      });
    }
  });
export const amenityRequestInputSchema = z
  .object({
    amenityId: z.uuid(),
    slotId: z.uuid(),
    date: z.iso.date(),
    unitId: z.uuid(),
    guestCount: z.number().int().min(1).max(10000),
    rulesAccepted: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenityRequestBundleInputSchema = z
  .object({
    unitId: z.uuid(),
    rulesAccepted: z.boolean(),
    items: z
      .array(
        z
          .object({
            amenityId: z.uuid(),
            slotId: z.uuid(),
            date: z.iso.date(),
            guestCount: z.number().int().min(1).max(10000),
          })
          .strict(),
      )
      .min(1)
      .max(5),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    const keys = value.items.map(
      (item) => `${item.amenityId}:${item.slotId}:${item.date}`,
    );
    if (new Set(keys).size !== keys.length) {
      context.addIssue({
        code: 'custom',
        path: ['items'],
        message: 'Select each room, slot and date once.',
      });
    }
  });
export const amenityRequestPreviewInputSchema = z
  .object({ requestId: z.uuid() })
  .strict();
export const amenityRequestDecisionInputSchema = z
  .object({
    requestId: z.uuid(),
    decision: z.enum(['approved', 'rejected', 'cancelled']),
    reason: z.string().trim().max(500).nullable(),
    expectedVersion: z.number().int().min(1),
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenityWatchInputSchema = z
  .object({
    amenityId: z.uuid(),
    slotId: z.uuid().nullable(),
    date: z.iso.date(),
    unitId: z.uuid(),
    anyTime: z.boolean(),
    guestCount: z.number().int().min(1).max(10000),
    sourceRequestId: z.uuid().nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (value) => value.anyTime === (value.slotId === null),
    'Choose one exact slot or any time on this date.',
  );
export const amenityWatchStopInputSchema = z.object({
  watchId: z.uuid(),
});
export const amenityRequestsSchema = z.array(
  z.object({
    id: z.uuid(),
    amenity_id: z.uuid(),
    amenity_name: z.string(),
    slot_id: z.uuid(),
    unit_id: z.uuid(),
    local_date: z.iso.date(),
    guest_count: z.number().int(),
    status: z.enum(['pending', 'approved', 'rejected', 'cancelled']),
    decision_reason: z.string().nullable(),
    version: z.number().int().positive(),
    created_at: timestamp,
    items: z.array(
      z.object({
        id: z.uuid(),
        amenity_id: z.uuid(),
        amenity_name: z.string(),
        slot_id: z.uuid(),
        local_date: z.iso.date(),
        guest_count: z.number().int().positive(),
        status: z.enum(['pending', 'approved', 'rejected', 'cancelled']),
        booking_id: z.uuid().nullable(),
        position: z.number().int().min(1).max(5),
      }),
    ),
  }),
);
export const amenityWatchesSchema = z.array(
  z.object({
    id: z.uuid(),
    amenity_id: z.uuid(),
    amenity_name: z.string(),
    slot_id: z.uuid().nullable(),
    local_date: z.iso.date(),
    any_time: z.boolean(),
    active: z.boolean(),
    notified_at: timestamp.nullable(),
    created_at: timestamp,
  }),
);
export const amenityEquipmentSaveInputSchema = z
  .object({
    equipmentId: z.uuid().nullable(),
    amenityId: z.uuid().nullable(),
    name: z.string().trim().min(1).max(120),
    quantity: z.number().int().min(1).max(10000),
    feeRupees: nonnegativeRupeesSchema,
    depositRupees: nonnegativeRupeesSchema,
    active: z.boolean(),
    expectedVersion: z.number().int().positive().nullable(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenityEquipmentReserveInputSchema = z
  .object({
    equipmentId: z.uuid(),
    reservationId: z.uuid(),
    quantity: z.number().int().min(1).max(10000),
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenityStandaloneEquipmentReserveInputSchema = z
  .object({
    equipmentId: z.uuid(),
    unitId: z.uuid(),
    startsLocal: localDateTime,
    endsLocal: localDateTime,
    quantity: z.number().int().min(1).max(10000),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (value) => value.endsLocal > value.startsLocal,
    'Equipment hire must end after it starts.',
  );
export const amenityStandaloneEquipmentTransitionInputSchema = z
  .object({
    hireId: z.uuid(),
    action: z.enum(['issued', 'returned', 'missing', 'damaged', 'cancelled']),
    evidencePath: z.string().max(500).nullable(),
    expectedVersion: z.number().int().positive(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      (value.action === 'missing' || value.action === 'damaged') &&
      !value.evidencePath
    ) {
      context.addIssue({
        code: 'custom',
        path: ['evidencePath'],
        message: 'Add evidence for missing or damaged equipment.',
      });
    }
  });
export const amenityStandaloneEquipmentAssignmentInputSchema = z
  .object({
    hireId: z.uuid(),
    membershipId: z.uuid().nullable(),
  })
  .strict();
export const amenityStandaloneEquipmentDepositEventInputSchema = z
  .object({
    hireId: z.uuid(),
    kind: z.enum(['receipt', 'refund', 'deduction']),
    amountRupees: rupeesSchema,
    eventDate: z.iso.date(),
    evidencePath: z.string().min(1).max(500),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict();
export const amenityEquipmentTransitionInputSchema = z
  .object({
    equipmentReservationId: z.uuid(),
    action: z.enum(['issued', 'returned', 'missing', 'damaged']),
    quantity: z.number().int().min(1).max(10000),
    note: z.string().trim().max(500).nullable(),
    evidencePath: z.string().max(500).nullable(),
    expectedVersion: z.number().int().positive(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      (value.action === 'missing' || value.action === 'damaged') &&
      !value.evidencePath
    ) {
      context.addIssue({
        code: 'custom',
        path: ['evidencePath'],
        message: 'Add evidence for missing or damaged equipment.',
      });
    }
  });
export const amenityEquipmentReplacementOfferInputSchema = z
  .object({
    workId: z.uuid(),
    replacementEquipmentId: z.uuid(),
    expectedVersion: z.number().int().positive(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenityEquipmentReplacementDecisionInputSchema = z
  .object({
    workId: z.uuid(),
    decision: z.enum(['accept', 'replan', 'cancel']),
    expectedVersion: z.number().int().positive(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenityEquipmentReplacementWorkSchema = z.array(
  z.object({
    id: z.uuid(),
    source_kind: z.enum(['linked', 'standalone']),
    source_id: z.uuid(),
    booking_id: z.uuid().nullable(),
    unit_number: z.string(),
    original_equipment_id: z.uuid(),
    original_equipment_name: z.string(),
    replacement_equipment_id: z.uuid().nullable(),
    replacement_equipment_name: z.string().nullable(),
    quantity: z.number().int().positive(),
    starts_at: timestamp,
    ends_at: timestamp,
    original_fee_paise: z.number().int().nonnegative(),
    original_deposit_paise: z.number().int().nonnegative(),
    can_decide: z.boolean(),
    status: z.enum([
      'open',
      'offered',
      'accepted',
      'replan_requested',
      'cancelled',
      'source_closed',
    ]),
    version: z.number().int().positive(),
    created_at: timestamp,
    updated_at: timestamp,
  }),
);
export type AmenityEquipmentReplacementWork = z.infer<
  typeof amenityEquipmentReplacementWorkSchema
>[number];
export const amenityCheckInputSchema = z
  .object({
    reservationId: z.uuid(),
    phase: z.enum(['before', 'attendance', 'after']),
    attendeeCount: z.number().int().min(0).max(10000).nullable(),
    note: z.string().trim().max(1000).nullable(),
    evidencePath: z.string().max(500).nullable(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenityEquipmentSchema = z.array(
  z.object({
    id: z.uuid(),
    amenity_id: z.uuid().nullable(),
    name: z.string(),
    quantity: z.number().int().positive(),
    unavailable_quantity: z.number().int().nonnegative(),
    fee_paise: z.number().int().nonnegative(),
    deposit_paise: z.number().int().nonnegative(),
    active: z.boolean(),
    version: z.number().int().positive(),
    updated_at: timestamp,
  }),
);
export const amenityReservationsSchema = z.array(
  z.object({
    id: z.uuid(),
    booking_id: z.uuid(),
    amenity_id: z.uuid(),
    amenity_name: z.string(),
    unit_id: z.uuid(),
    unit_number: z.string(),
    actual_starts_at: timestamp,
    actual_ends_at: timestamp,
    guest_count: z.number().int(),
    attendee_count: z.number().int().positive(),
    assigned_supervisor_membership_id: z.uuid().nullable(),
    status: z.enum([
      'awaiting_deposit',
      'confirmed',
      'cancelled',
      'used',
      'no_show',
    ]),
    version: z.number().int().positive(),
    equipment: z.array(
      z.object({
        id: z.uuid(),
        equipment_id: z.uuid(),
        name: z.string(),
        quantity: z.number().int(),
        issued_quantity: z.number().int(),
        returned_quantity: z.number().int(),
        status: z.enum([
          'reserved',
          'issued',
          'returned',
          'missing',
          'damaged',
          'cancelled',
        ]),
        version: z.number().int().positive(),
      }),
    ),
  }),
);
export const amenityEquipmentHiresSchema = z.array(
  z.object({
    id: z.uuid(),
    equipment_id: z.uuid(),
    equipment_name: z.string(),
    unit_id: z.uuid(),
    starts_at: timestamp,
    ends_at: timestamp,
    quantity: z.number().int().positive(),
    fee_total_paise: z.number().int().nonnegative(),
    deposit_total_paise: z.number().int().nonnegative(),
    deposit_held_paise: z.number().int().nonnegative(),
    status: z.enum([
      'awaiting_deposit',
      'confirmed',
      'issued',
      'returned',
      'missing',
      'damaged',
      'cancelled',
    ]),
    version: z.number().int().positive(),
    assigned_supervisor_membership_id: z.uuid().nullable(),
    created_at: timestamp,
  }),
);
export const amenityDamageOpenInputSchema = z
  .object({
    reservationId: z.uuid(),
    amountRupees: rupeesSchema,
    evidencePath: z.string().min(1).max(500),
    reason: z.string().trim().min(5).max(1000),
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenityDamageResponseInputSchema = z
  .object({
    caseId: z.uuid(),
    response: z.enum(['agree', 'dispute']),
    note: z.string().trim().max(1000).nullable(),
    expectedVersion: z.number().int().positive(),
  })
  .strict();
export const amenityDamageSettleInputSchema = z
  .object({
    caseId: z.uuid(),
    expectedVersion: z.number().int().positive(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenityDamageResolveInputSchema = z
  .object({
    caseId: z.uuid(),
    resolvedAmountRupees: nonnegativeRupeesSchema,
    note: z.string().trim().min(5).max(1000),
    expectedVersion: z.number().int().positive(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenityInspectionAssignmentInputSchema = z
  .object({
    reservationId: z.uuid(),
    membershipId: z.uuid().nullable(),
  })
  .strict();
export const amenityInspectionSupervisorsSchema = z.array(
  z
    .object({
      membership_id: z.uuid(),
      user_id: z.uuid(),
      name: z.string(),
    })
    .strict(),
);
export const amenityFacilitySummarySchema = z
  .object({
    upcoming_reservations: z.number().int().nonnegative(),
    equipment_returns_due: z.number().int().nonnegative(),
    open_damage_reviews: z.number().int().nonnegative(),
    today_reservations: z.number().int().nonnegative(),
  })
  .strict();
export const amenityDamageCasesSchema = z.array(
  z.object({
    id: z.uuid(),
    reservation_id: z.uuid(),
    booking_id: z.uuid(),
    amount_paise: z.number().int().positive(),
    evidence_path: z.string(),
    reason: z.string(),
    status: z.enum([
      'awaiting_response',
      'agreed',
      'disputed',
      'settled',
      'manual_required',
      'cancelled',
    ]),
    response_deadline: timestamp,
    household_response: z.enum(['agree', 'dispute']).nullable(),
    household_note: z.string().nullable(),
    resolution_note: z.string().nullable(),
    deduction_paise: z.number().int().nullable(),
    fine_paise: z.number().int().nullable(),
    refund_paise: z.number().int().nullable(),
    settlement_mode: z.enum(['deposit_first', 'full_fine']).nullable(),
    version: z.number().int().positive(),
    created_at: timestamp,
  }),
);
export const amenitySeriesSchema = z.array(
  z.object({
    id: z.uuid(),
    amenity_id: z.uuid(),
    unit_id: z.uuid(),
    pattern: z.string(),
    status: z.enum(['active', 'cancelled', 'completed']),
    version: z.number().int().positive(),
    dates: z.array(
      z.object({
        id: z.uuid(),
        local_date: z.iso.date(),
        original_date: z.iso.date(),
        booking_id: z.uuid(),
        state: z.enum(['confirmed', 'skipped', 'cancelled', 'moved']),
        version: z.number().int().positive(),
      }),
    ),
  }),
);
export type AmenitySeries = z.infer<typeof amenitySeriesSchema>;
export const amenityCancelInputSchema = z
  .object({
    bookingId: z.uuid(),
    reason: z.string().trim().min(1).max(500).nullable(),
  })
  .strict();

export const amenityDepositPolicyInputSchema = z
  .object({ policy: z.enum(['per_amenity', 'immediate']) })
  .strict();

export const amenityDepositOverrideInputSchema = z
  .object({
    bookingId: z.uuid(),
    amountRupees: rupeesSchema,
    reason: z.string().trim().min(1).max(500),
    clientRequestId: z.uuid(),
  })
  .strict();

export const amenityDepositEventInputSchema = z
  .object({
    bookingId: z.uuid(),
    kind: z.enum(['receipt', 'refund', 'deduction']),
    amountRupees: rupeesSchema,
    eventDate: z.iso.date(),
    accountId: z.uuid().nullable(),
    reference: z.string().trim().max(120).nullable(),
    reason: z.string().trim().max(500).nullable(),
    evidencePath: z.string().max(500).nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      (value.kind === 'receipt' || value.kind === 'refund') &&
      value.accountId === null
    ) {
      context.addIssue({
        code: 'custom',
        path: ['accountId'],
        message: 'Choose an active cash or bank account.',
      });
    }
    if (
      value.kind !== 'receipt' &&
      (!value.reason || value.reason.length === 0)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Enter a reason.',
      });
    }
    if (value.kind === 'deduction' && value.evidencePath === null) {
      context.addIssue({
        code: 'custom',
        path: ['evidencePath'],
        message: 'Upload private deduction evidence.',
      });
    }
  });

export const amenityDepositVoidInputSchema = z
  .object({
    eventId: z.uuid(),
    reason: z.string().trim().min(1).max(500),
    clientRequestId: z.uuid(),
  })
  .strict();

export const AMENITY_DEPOSIT_EVIDENCE_TYPES = [
  'image/jpeg',
  'image/png',
  'application/pdf',
] as const;

export const amenityDepositUploadInputSchema = z
  .object({
    bookingId: z.uuid(),
    contentType: z.enum(AMENITY_DEPOSIT_EVIDENCE_TYPES),
    sizeBytes: z
      .number()
      .int()
      .positive()
      .max(5 * 1024 * 1024),
  })
  .strict();

export const amenityDepositEvidencePathSchema = z
  .string()
  .max(500)
  .regex(
    /^[0-9a-f-]{36}\/amenity-deposits\/[0-9a-f-]{36}\/[0-9a-f-]+\.(jpg|png|pdf)$/i,
  );

export const amenitySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  capacity: z.number().int().positive(),
  fee_paise: z.number().int().nonnegative().safe(),
  deposit_paise: z.number().int().positive().safe().nullable(),
  deposit_required_before_confirmation: z.boolean(),
  rules: z.string(),
  active: z.boolean(),
  updated_at: timestamp,
});
export const amenitySlotSchema = z.object({
  id: z.uuid(),
  amenity_id: z.uuid(),
  weekday: z.number().int().min(0).max(6),
  start: time,
  end: time,
});
export const amenityOccurrenceSchema = z.object({
  slot_id: z.uuid(),
  amenity_id: z.uuid(),
  starts_at: timestamp,
  ends_at: timestamp,
  available: z.boolean(),
});
export const amenityBookingSchema = z.object({
  id: z.uuid(),
  amenity_id: z.uuid(),
  amenity_name: z.string(),
  unit_number: z.string(),
  starts_at: timestamp,
  ends_at: timestamp,
  guest_count: z.number().int(),
  fee_paise: z.number().int().nonnegative().safe(),
  rules_snapshot: z.string(),
  status: z.enum(['awaiting_deposit', 'confirmed', 'cancelled']),
  cancel_reason: z.string().nullable(),
  cancelled_at: z.iso.datetime({ offset: true }).nullable(),
  cancelled_by_name: z.string().nullable(),
  can_cancel: z.boolean(),
  deposit: z
    .object({
      original_amount_paise: z.number().int().positive().safe(),
      current_amount_paise: z.number().int().positive().safe(),
      required_before_confirmation: z.boolean(),
      version: z.number().int().positive(),
      received_paise: z.number().int().nonnegative().safe(),
      refunded_paise: z.number().int().nonnegative().safe(),
      deducted_paise: z.number().int().nonnegative().safe(),
      held_paise: z.number().int().nonnegative().safe(),
      remaining_paise: z.number().int().nonnegative().safe(),
      can_override: z.boolean(),
      events: z.array(
        z.object({
          id: z.uuid(),
          kind: z.enum([
            'receipt',
            'refund',
            'deduction',
            'terms_change',
            'void',
          ]),
          amount_paise: z.number().int().positive().safe().nullable(),
          event_date: z.iso.date().nullable(),
          account_name: z.string().nullable(),
          evidence_path: z.string().nullable(),
          reason: z.string().nullable(),
          reference: z.string().nullable(),
          voids_event_id: z.uuid().nullable(),
          created_at: timestamp,
          is_voided: z.boolean(),
        }),
      ),
    })
    .nullable(),
});
export const amenityWorkspaceSchema = z.object({
  today: z.iso.date(),
  date: z.iso.date(),
  timezone: z.string(),
  can_manage: z.boolean(),
  can_book: z.boolean(),
  billing_enabled: z.boolean(),
  expense_enabled: z.boolean(),
  deposit_confirmation_policy: z.enum(['per_amenity', 'immediate']),
  amenities: z.array(amenitySchema),
  slots: z.array(amenitySlotSchema),
  occurrences: z.array(amenityOccurrenceSchema),
  units: z.array(z.object({ id: z.uuid(), number: z.string() })),
  expense_accounts: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      account_type: z.enum(['cash', 'bank']),
    }),
  ),
  busy: z.array(
    z
      .object({
        amenity_id: z.uuid(),
        starts_at: timestamp,
        ends_at: timestamp,
      })
      .strict(),
  ),
  bookings: z.array(amenityBookingSchema),
});
export type AmenityWorkspace = z.infer<typeof amenityWorkspaceSchema>;
export const amenityCalendarSchema = z
  .object({
    month: amenityMonthSchema,
    timezone: z.string().min(1),
    identity_mode: amenityCalendarIdentitySchema,
    items: z.array(
      z
        .object({
          amenity_id: z.uuid(),
          amenity_name: z.string().min(1).max(120),
          starts_at: timestamp,
          ends_at: timestamp,
          booker_name: z.string().max(120).nullable(),
          unit_number: z.string().max(50).nullable(),
          overlap_warning: z.boolean(),
        })
        .strict(),
    ),
  })
  .strict();
export const amenityCalendarSettingsSchema = z
  .object({
    resident_calendar_identity: amenityCalendarIdentitySchema,
    deposit_confirmation_policy: z.enum(['per_amenity', 'immediate']),
    directory_enabled: z.boolean(),
    can_manage: z.boolean(),
  })
  .strict();

export const AMENITY_FACILITY_SOURCE_TYPES = [
  'amenity_booking',
  'asset',
  'amc_visit',
  'service_request',
] as const;
export const amenityFacilitySourceTypeSchema = z.enum(
  AMENITY_FACILITY_SOURCE_TYPES,
);
export const amenityActivityInputSchema = z
  .object({
    sourceType: amenityFacilitySourceTypeSchema,
    sourceId: z.uuid(),
    activityKind: z.enum(['use', 'issue']),
    occurredAtLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
    note: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .transform((value) => (value ? value : null)),
    clientRequestId: z.uuid(),
  })
  .strict();
export const amenityFacilitiesReportSchema = z
  .object({
    timezone: z.string().min(1),
    can_record: z.boolean(),
    limit: z.number().int().min(1).max(100),
    offset: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    source_choices: z.array(
      z
        .object({
          source_kind: amenityFacilitySourceTypeSchema,
          source_id: z.uuid(),
          label: z.string().min(1).max(200),
        })
        .strict(),
    ),
    items: z.array(
      z
        .object({
          id: z.uuid(),
          source_kind: amenityFacilitySourceTypeSchema,
          source_id: z.uuid(),
          source_label: z.string().min(1).max(200),
          activity_kind: z.enum(['use', 'issue']),
          event_at: timestamp,
          note: z.string().max(500).nullable(),
          actor_name: z.string().min(1).max(120),
          created_at: timestamp,
        })
        .strict(),
    ),
  })
  .strict();
export type Amenity = z.infer<typeof amenitySchema>;
export type AmenitySlot = z.infer<typeof amenitySlotSchema>;
export type AmenityOccurrence = z.infer<typeof amenityOccurrenceSchema>;
export type AmenityBooking = z.infer<typeof amenityBookingSchema>;
export type AmenityCalendar = z.infer<typeof amenityCalendarSchema>;
export type AmenityCalendarIdentity = z.infer<
  typeof amenityCalendarIdentitySchema
>;
export type AmenityFacilitiesReport = z.infer<
  typeof amenityFacilitiesReportSchema
>;
