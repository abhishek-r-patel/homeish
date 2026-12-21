// Validate venue organisers, programmes, seats, attendance, statements and private receipts.
import { z } from 'zod';

const paise = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const positivePaise = paise.refine((value) => value > 0);
const version = z.number().int().min(1).max(2_147_483_647);
const timestamp = z.iso.datetime({ offset: true });
const isoDate = z.iso.date();
const periodMonth = z.iso
  .date()
  .refine(
    (value) => value.endsWith('-01'),
    'Choose the first date of a month.',
  );
const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

export const organiserInputSchema = z
  .object({
    organiserId: z.uuid().nullable(),
    name: z.string().trim().min(1).max(120),
    organiserKind: z.enum(['resident', 'society', 'external']),
    contactReference: nullableText(200),
    active: z.boolean(),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (input) =>
      (input.organiserId === null) === (input.expectedVersion === null),
    'Refresh the organiser before editing.',
  );

export const hireAgreementInputSchema = z
  .object({
    agreementId: z.uuid().nullable(),
    organiserId: z.uuid(),
    title: z.string().trim().min(1).max(150),
    programmeKind: z.enum([
      'class',
      'free_group',
      'one_off_hire',
      'recurring_hire',
    ]),
    startsOn: isoDate,
    endsOn: isoDate,
    rateBasis: z.enum([
      'free',
      'session',
      'hourly',
      'monthly',
      'sales_percentage',
    ]),
    ratePaise: paise,
    salesRateBps: z.number().int().min(1).max(10000).nullable(),
    cancellationFeePaise: paise,
    monthlyMode: z.enum(['active_days', 'full_month']),
    dueDays: z.number().int().min(1).max(90),
    depositPaise: paise,
    terms: z.string().trim().min(3).max(5000),
    activate: z.boolean(),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.endsOn < input.startsOn) {
      context.addIssue({
        code: 'custom',
        path: ['endsOn'],
        message: 'The agreement must end on or after its start.',
      });
    }
    if ((input.agreementId === null) !== (input.expectedVersion === null)) {
      context.addIssue({
        code: 'custom',
        path: ['expectedVersion'],
        message: 'Refresh the agreement before editing.',
      });
    }
    if (
      (input.rateBasis === 'sales_percentage') !==
      (input.salesRateBps !== null)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['salesRateBps'],
        message:
          'Sales percentage rates need basis points; other rates do not.',
      });
    }
    if (input.rateBasis === 'free' && input.ratePaise !== 0) {
      context.addIssue({
        code: 'custom',
        path: ['ratePaise'],
        message: 'A free agreement has a zero venue rate.',
      });
    }
    if (
      ['session', 'hourly', 'monthly'].includes(input.rateBasis) &&
      input.ratePaise === 0
    ) {
      context.addIssue({
        code: 'custom',
        path: ['ratePaise'],
        message: 'Enter a positive venue rate.',
      });
    }
  });

export const hireAgreementStateInputSchema = z
  .object({
    agreementId: z.uuid(),
    state: z.enum(['active', 'suspended', 'closed']),
    expectedVersion: version,
    reason: z.string().trim().min(3).max(1000),
  })
  .strict();

export const programmeBatchInputSchema = z
  .object({
    batchId: z.uuid().nullable(),
    agreementId: z.uuid(),
    title: z.string().trim().min(1).max(150),
    bookingMode: z.enum(['whole_batch', 'drop_in']),
    seatCapacity: z.number().int().min(1).max(10000),
    trialEnabled: z.boolean(),
    open: z.boolean(),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const programmeGuestLimitInputSchema = z
  .object({
    amenityId: z.uuid(),
    limit: z.number().int().min(0).max(10000),
    expectedUpdatedAt: timestamp,
  })
  .strict();

const equipmentSelectionSchema = z
  .array(
    z
      .object({
        equipmentId: z.uuid(),
        quantity: z.number().int().min(1).max(10000),
      })
      .strict(),
  )
  .max(20);

export const programmeSessionInputSchema = z
  .object({
    batchId: z.uuid(),
    amenityIds: z.array(z.uuid()).min(1).max(5),
    startsAt: timestamp,
    endsAt: timestamp,
    seatCapacity: z.number().int().min(1).max(10000),
    organiserGuestCount: z.number().int().min(0).max(10000),
    equipment: equipmentSelectionSchema,
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (input) =>
      new Date(input.endsAt).getTime() > new Date(input.startsAt).getTime(),
    'The programme session must end after it starts.',
  );

export const programmeSessionTransitionInputSchema = z
  .object({
    sessionId: z.uuid(),
    action: z.enum(['delivered', 'cancel', 'move']),
    newStartsAt: timestamp.nullable(),
    newEndsAt: timestamp.nullable(),
    deliveredMinutes: z.number().int().min(1).max(1_000_000).nullable(),
    cancelledFeePaise: paise,
    expectedVersion: version,
  })
  .strict();

export const programmeEnrolmentInputSchema = z
  .object({
    batchId: z.uuid(),
    sessionId: z.uuid().nullable(),
    unitId: z.uuid(),
    residentSeats: z.number().int().min(0).max(100),
    dependentSeats: z.number().int().min(0).max(100),
    organiserGuestSeats: z.number().int().min(0).max(100),
    guardianConfirmed: z.boolean(),
    trial: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((input, context) => {
    if (
      input.residentSeats + input.dependentSeats + input.organiserGuestSeats <
      1
    ) {
      context.addIssue({
        code: 'custom',
        path: ['residentSeats'],
        message: 'Choose at least one seat.',
      });
    }
    if (input.dependentSeats > 0 && !input.guardianConfirmed) {
      context.addIssue({
        code: 'custom',
        path: ['guardianConfirmed'],
        message: 'Confirm guardianship for every dependent seat.',
      });
    }
  });

export const attendanceInputSchema = z
  .object({
    sessionId: z.uuid(),
    enrolmentId: z.uuid(),
    attendanceKind: z.enum(['attended', 'no_show', 'cancelled']),
    attendedSeats: z.number().int().min(0).max(100),
    note: nullableText(500),
    clientRequestId: z.uuid(),
  })
  .strict();

export const makeupGrantInputSchema = z
  .object({
    enrolmentId: z.uuid(),
    originalSessionId: z.uuid(),
    seatCount: z.number().int().min(1).max(100),
    reason: z.string().trim().min(3).max(500),
    expiresOn: isoDate,
    clientRequestId: z.uuid(),
  })
  .strict();

export const makeupRedeemInputSchema = z
  .object({
    makeupId: z.uuid(),
    sessionId: z.uuid(),
    expectedVersion: version,
  })
  .strict();

export const programmeAlertInputSchema = z
  .object({
    sessionId: z.uuid(),
    requestedSeats: z.number().int().min(1).max(100),
    stop: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const salesDeclarationInputSchema = z
  .object({
    agreementId: z.uuid(),
    periodMonth,
    collectedSalesPaise: paise,
    eligibleRefundsPaise: paise,
    reference: z.string().trim().min(1).max(200),
    confirm: z.boolean(),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (input) => input.eligibleRefundsPaise <= input.collectedSalesPaise,
    'Eligible refunds cannot exceed original sales.',
  );

export const statementPreviewInputSchema = z
  .object({
    agreementId: z.uuid(),
    periodMonth,
  })
  .strict();

export const statementIssueInputSchema = z
  .object({
    agreementId: z.uuid(),
    periodMonth,
    pdfPath: nullableText(500),
  })
  .strict();

export const hireDepositInputSchema = z
  .object({
    agreementId: z.uuid(),
    eventKind: z.enum(['receipt', 'refund', 'retained']),
    amountPaise: positivePaise,
    externalReference: z.string().trim().min(1).max(200),
    evidenceReference: z.string().trim().min(1).max(500),
    occurredOn: isoDate,
    reason: z.string().trim().min(3).max(1000),
    clientRequestId: z.uuid(),
  })
  .strict();

export const hireReceiptInputSchema = z
  .object({
    statementId: z.uuid(),
    expenseEntryId: z.uuid(),
    amountPaise: positivePaise,
    clientRequestId: z.uuid(),
  })
  .strict();

export const statementDisputeInputSchema = z
  .object({
    statementId: z.uuid(),
    lineId: z.uuid().nullable(),
    amountPaise: positivePaise,
    reason: z.string().trim().min(3).max(1000),
    clientRequestId: z.uuid(),
  })
  .strict();

export const statementDisputeResolveInputSchema = z
  .object({
    disputeId: z.uuid(),
    decision: z.enum(['resolved', 'rejected']),
    resolution: z.string().trim().min(3).max(1000),
  })
  .strict();

const organiserSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    organiser_kind: z.enum(['resident', 'society', 'external']),
    contact_reference: z.string().nullable(),
    active: z.boolean(),
    version,
  })
  .strict();

const agreementSchema = z
  .object({
    id: z.uuid(),
    organiser_id: z.uuid(),
    title: z.string(),
    programme_kind: z.enum([
      'class',
      'free_group',
      'one_off_hire',
      'recurring_hire',
    ]),
    starts_on: isoDate,
    ends_on: isoDate,
    rate_basis: z.enum([
      'free',
      'session',
      'hourly',
      'monthly',
      'sales_percentage',
    ]),
    rate_paise: z.string().regex(/^\d+$/),
    sales_rate_bps: z.number().int().nullable(),
    cancellation_fee_paise: z.string().regex(/^\d+$/),
    monthly_mode: z.enum(['active_days', 'full_month']),
    due_days: z.number().int(),
    deposit_paise: z.string().regex(/^\d+$/),
    terms: z.string(),
    status: z.enum(['draft', 'active', 'suspended', 'closed']),
    version,
  })
  .strict();

const batchSchema = z
  .object({
    id: z.uuid(),
    agreement_id: z.uuid(),
    title: z.string(),
    booking_mode: z.enum(['whole_batch', 'drop_in']),
    seat_capacity: z.number().int(),
    trial_enabled: z.boolean(),
    status: z.enum(['draft', 'open', 'suspended', 'closed', 'cancelled']),
    version,
  })
  .strict();

const sessionSchema = z
  .object({
    id: z.uuid(),
    batch_id: z.uuid(),
    starts_at: timestamp,
    ends_at: timestamp,
    seat_capacity: z.number().int(),
    organiser_guest_count: z.number().int(),
    status: z.enum(['scheduled', 'delivered', 'cancelled', 'no_show']),
    version,
    remaining_seats: z.number().int().nonnegative(),
  })
  .strict();

const enrolmentSchema = z
  .object({
    id: z.uuid(),
    batch_id: z.uuid(),
    session_id: z.uuid().nullable(),
    unit_id: z.uuid(),
    seat_count: z.number().int().positive(),
    dependent_seats: z.number().int(),
    resident_seats: z.number().int(),
    organiser_guest_seats: z.number().int(),
    enrolment_mode: z.enum(['batch', 'drop_in', 'trial']),
    status: z.enum(['active', 'withdrawn', 'cancelled', 'completed']),
    version,
    is_mine: z.boolean(),
  })
  .strict();

const makeupSchema = z
  .object({
    id: z.uuid(),
    enrolment_id: z.uuid(),
    original_session_id: z.uuid(),
    replacement_session_id: z.uuid().nullable(),
    seat_count: z.number().int(),
    expires_on: isoDate,
    status: z.enum(['available', 'reserved', 'used', 'expired', 'cancelled']),
    version,
  })
  .strict();

const statementSchema = z
  .object({
    id: z.uuid(),
    agreement_id: z.uuid(),
    period_month: isoDate,
    version,
    due_date: isoDate,
    amount_due_paise: z.string().regex(/^\d+$/),
    paid_paise: z.string().regex(/^\d+$/),
    dispute_paise: z.string().regex(/^\d+$/),
    status: z.enum([
      'issued',
      'part_paid',
      'settled',
      'disputed',
      'superseded',
    ]),
    pdf_path: z.string().nullable(),
    issued_at: timestamp,
  })
  .strict();

export const venueProgrammesSchema = z
  .object({
    can_manage: z.boolean(),
    amenities: z.array(
      z
        .object({
          id: z.uuid(),
          name: z.string(),
          programme_guest_limit: z.number().int().min(0).max(10000),
          updated_at: timestamp,
        })
        .strict(),
    ),
    organisers: z.array(organiserSchema),
    agreements: z.array(agreementSchema),
    batches: z.array(batchSchema),
    sessions: z.array(sessionSchema),
    enrolments: z.array(enrolmentSchema),
    makeups: z.array(makeupSchema),
    statements: z.array(statementSchema),
    disputes: z.array(
      z
        .object({
          id: z.uuid(),
          statement_id: z.uuid(),
          line_id: z.uuid().nullable(),
          amount_paise: z.string().regex(/^\d+$/),
          reason: z.string(),
          status: z.enum(['open', 'resolved', 'rejected']),
          resolution: z.string().nullable(),
          opened_at: timestamp,
        })
        .strict(),
    ),
  })
  .strict();

export const venueStatementPreviewSchema = z
  .object({
    subtotal_paise: z.number().int().nonnegative(),
    equipment_paise: z.number().int().nonnegative(),
    credit_paise: z.number().int().nonnegative(),
    amount_due_paise: z.number().int().nonnegative(),
    rate_snapshot: z
      .object({
        rate_basis: z.enum([
          'free',
          'session',
          'hourly',
          'monthly',
          'sales_percentage',
        ]),
        rate_paise: z.number().int().nonnegative(),
        sales_rate_bps: z.number().int().nullable(),
        monthly_mode: z.enum(['active_days', 'full_month']),
        due_days: z.number().int(),
        cancelled_fee_paise: z.number().int().nonnegative(),
      })
      .strict(),
    lines: z.array(
      z
        .object({
          session_id: z.uuid().nullable(),
          line_kind: z.enum([
            'usage',
            'cancellation',
            'equipment',
            'sales',
            'adjustment',
          ]),
          description: z.string(),
          basis: z.string(),
          quantity: z.number().nonnegative(),
          rate_paise: z.number().int().nonnegative(),
          amount_paise: z.number().int().nonnegative(),
        })
        .strict(),
    ),
  })
  .strict();

export const venueStatementDocumentSchema = z
  .object({
    id: z.uuid(),
    agreement_title: z.string(),
    organiser_name: z.string(),
    period_month: isoDate,
    version,
    due_date: isoDate,
    subtotal_paise: z.string().regex(/^\d+$/),
    equipment_paise: z.string().regex(/^\d+$/),
    credit_paise: z.string().regex(/^\d+$/),
    amount_due_paise: z.string().regex(/^\d+$/),
    paid_paise: z.string().regex(/^\d+$/),
    dispute_paise: z.string().regex(/^\d+$/),
    status: z.string(),
    issued_at: timestamp,
    lines: z.array(
      z
        .object({
          description: z.string(),
          basis: z.string(),
          quantity: z.string(),
          rate_paise: z.string(),
          amount_paise: z.string(),
        })
        .strict(),
    ),
  })
  .strict();

export type AmenityOrganiser = z.infer<typeof organiserSchema>;
export type AmenityHireAgreement = z.infer<typeof agreementSchema>;
export type AmenityBatch = z.infer<typeof batchSchema>;
export type AmenitySession = z.infer<typeof sessionSchema>;
export type AmenityEnrolment = z.infer<typeof enrolmentSchema>;
export type AmenityProgrammeWorkspace = z.infer<typeof venueProgrammesSchema>;
export type AmenityVenueStatementPreview = z.infer<
  typeof venueStatementPreviewSchema
>;
