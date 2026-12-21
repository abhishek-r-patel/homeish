// Verify recurring schedule overlap, exact free/paid fees and versioned booking inputs.
import { describe, expect, it } from 'vitest';
import {
  amenityActivityInputSchema,
  amenityClosurePreviewInputSchema,
  amenityDamageOpenInputSchema,
  amenityCapacityInputSchema,
  amenityAccessibilityFilterSchema,
  amenityCalendarVisibilityInputSchema,
  amenityDepositEventInputSchema,
  amenityInputSchema,
  amenityBookingInputSchema,
  amenityBookingSchema,
  amenityEquipmentReserveInputSchema,
  amenityEquipmentTransitionInputSchema,
  amenityEquipmentReplacementDecisionInputSchema,
  amenityEquipmentReplacementOfferInputSchema,
  amenitySeriesInputSchema,
  amenitySeriesDateChangeInputSchema,
  amenityWatchInputSchema,
} from '../../src/modules/amenity/schemas/validation';
import { selectAccessibleAmenityIds } from '../../src/modules/amenity/accessibility-search';
const id = '9a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const amenity = {
  amenityId: null,
  name: 'Hall',
  capacity: 4,
  feeRupees: '0.00',
  depositRupees: '0.00',
  depositRequired: false,
  rules: 'Clean up',
  active: true,
  slots: [{ weekday: 1, start: '09:00', end: '10:00' }],
  expectedUpdatedAt: null,
  clientRequestId: id,
};
describe('amenity validation', () => {
  it('accepts adjacent or different-weekday slots but rejects overlapping and inverted slots', () => {
    expect(
      amenityInputSchema.safeParse({
        ...amenity,
        slots: [...amenity.slots, { weekday: 1, start: '10:00', end: '11:00' }],
      }).success,
    ).toBe(true);
    expect(
      amenityInputSchema.safeParse({
        ...amenity,
        slots: [...amenity.slots, { weekday: 2, start: '09:00', end: '10:00' }],
      }).success,
    ).toBe(true);
    expect(
      amenityInputSchema.safeParse({
        ...amenity,
        slots: [...amenity.slots, { weekday: 1, start: '09:30', end: '11:00' }],
      }).success,
    ).toBe(false);
    expect(
      amenityInputSchema.safeParse({
        ...amenity,
        slots: [{ weekday: 1, start: '11:00', end: '10:00' }],
      }).success,
    ).toBe(false);
  });
  it('preserves exact optional fees and requires a loaded amenity version for editing', () => {
    expect(amenityInputSchema.parse(amenity).feeRupees).toBe(0);
    expect(
      amenityInputSchema.parse({ ...amenity, feeRupees: '123.45' }).feeRupees,
    ).toBe(12345);
    expect(
      amenityInputSchema.safeParse({ ...amenity, feeRupees: '1.001' }).success,
    ).toBe(false);
    expect(
      amenityInputSchema.safeParse({ ...amenity, amenityId: id }).success,
    ).toBe(false);
  });

  it('accepts optional deposit terms and requires positive evidence-backed event money', () => {
    expect(
      amenityInputSchema.parse({
        ...amenity,
        depositRupees: '2500.50',
        depositRequired: true,
      }),
    ).toMatchObject({
      depositRupees: 250050,
      depositRequired: true,
    });
    expect(
      amenityInputSchema.safeParse({
        ...amenity,
        depositRupees: '0.00',
        depositRequired: true,
      }).success,
    ).toBe(true);
    const event = {
      bookingId: id,
      kind: 'deduction',
      amountRupees: '50',
      eventDate: '2026-11-23',
      accountId: null,
      reference: null,
      reason: 'Cleaning charge',
      evidencePath: null,
      clientRequestId: id,
    };
    expect(amenityDepositEventInputSchema.safeParse(event).success).toBe(false);
    expect(
      amenityDepositEventInputSchema.safeParse({
        ...event,
        evidencePath: `${id}/amenity-deposits/${id}/${id}.pdf`,
      }).success,
    ).toBe(true);
  });
  it('rejects missing rules acknowledgement, fractional guests and injected booking fields', () => {
    const booking = {
      amenityId: id,
      slotId: id,
      date: '2099-01-05',
      unitId: id,
      guestCount: 2,
      rulesAccepted: true,
      expectedUpdatedAt: '2026-11-15T00:00:00Z',
      clientRequestId: id,
    };
    expect(
      amenityBookingInputSchema.safeParse({
        ...booking,
        rulesAccepted: undefined,
      }).success,
    ).toBe(false);
    expect(
      amenityBookingInputSchema.safeParse({ ...booking, guestCount: 1.5 })
        .success,
    ).toBe(false);
    expect(
      amenityBookingInputSchema.safeParse({ ...booking, fee_paise: 0 }).success,
    ).toBe(false);
  });

  it('keeps calendar visibility to the approved closed choices', () => {
    for (const identity of [
      'availability_only',
      'booker_name',
      'booker_name_and_unit',
    ]) {
      expect(
        amenityCalendarVisibilityInputSchema.safeParse({ identity }).success,
      ).toBe(true);
    }
    expect(
      amenityCalendarVisibilityInputSchema.safeParse({
        identity: 'phone_and_email',
      }).success,
    ).toBe(false);
  });

  it('validates P82 capacity, parent links, buffers and feature lists', () => {
    const capacity = {
      amenityId: id,
      parentAmenityId: null,
      bookingMode: 'shared',
      setupMinutes: 30,
      cleanupMinutes: 15,
      leadMinutes: 1440,
      horizonDays: 90,
      dailyLimit: 1,
      rollingLimit: 3,
      weeklyPeakLimit: 2,
      guestCapacity: 8,
      accessibilityFeatures: ['wheelchair_access', 'lift_access'],
      expectedUpdatedAt: '2026-11-15T00:00:00Z',
    };
    expect(amenityCapacityInputSchema.safeParse(capacity).success).toBe(true);
    expect(
      amenityCapacityInputSchema.safeParse({
        ...capacity,
        parentAmenityId: id,
      }).success,
    ).toBe(false);
    expect(
      amenityCapacityInputSchema.safeParse({
        ...capacity,
        accessibilityFeatures: ['wheelchair_access', 'wheelchair_access'],
      }).success,
    ).toBe(false);
  });

  it('keeps accessibility search and equipment decisions on closed choices', () => {
    expect(
      amenityAccessibilityFilterSchema.safeParse([
        'wheelchair_access',
        'accessible_toilet',
      ]).success,
    ).toBe(true);
    expect(
      amenityAccessibilityFilterSchema.safeParse(['private_health_record'])
        .success,
    ).toBe(false);
    const offer = {
      workId: id,
      replacementEquipmentId: id,
      expectedVersion: 1,
      clientRequestId: id,
    };
    expect(
      amenityEquipmentReplacementOfferInputSchema.safeParse(offer).success,
    ).toBe(true);
    expect(
      amenityEquipmentReplacementOfferInputSchema.safeParse({
        ...offer,
        feePaisenot: 0,
      }).success,
    ).toBe(false);
    expect(
      amenityEquipmentReplacementDecisionInputSchema.safeParse({
        workId: id,
        decision: 'automatic_charge',
        expectedVersion: 2,
        clientRequestId: id,
      }).success,
    ).toBe(false);
    expect([
      ...selectAccessibleAmenityIds(
        [
          {
            id: 'wheelchair',
            accessibility_features: ['wheelchair_access', 'lift_access'],
          },
          {
            id: 'toilet',
            accessibility_features: ['accessible_toilet'],
          },
        ],
        ['wheelchair_access', 'lift_access'],
      ),
    ]).toEqual(['wheelchair']);
    expect(
      selectAccessibleAmenityIds(
        [
          {
            id: 'wheelchair',
            accessibility_features: ['wheelchair_access'],
          },
        ],
        ['wheelchair_access', 'accessible_toilet'],
      ).size,
    ).toBe(0);
  });

  it('validates P82 series, watch and closure choices', () => {
    const series = {
      amenityId: id,
      slotId: id,
      unitId: id,
      pattern: 'weekly',
      guestCount: 8,
      rulesAccepted: true,
      dates: ['2099-01-05', '2099-01-12'],
      expectedUpdatedAt: '2026-11-15T00:00:00Z',
      clientRequestId: id,
    };
    expect(amenitySeriesInputSchema.safeParse(series).success).toBe(true);
    expect(
      amenitySeriesInputSchema.safeParse({
        ...series,
        dates: ['2099-01-05', '2099-01-05'],
      }).success,
    ).toBe(false);
    expect(
      amenitySeriesDateChangeInputSchema.safeParse({
        seriesDateId: id,
        action: 'move',
        newDate: null,
        reason: null,
        expectedVersion: 1,
      }).success,
    ).toBe(false);
    expect(
      amenityWatchInputSchema.safeParse({
        amenityId: id,
        slotId: null,
        date: '2099-01-05',
        unitId: id,
        anyTime: true,
        guestCount: 2,
        sourceRequestId: null,
        clientRequestId: id,
      }).success,
    ).toBe(true);
    expect(
      amenityWatchInputSchema.safeParse({
        amenityId: id,
        slotId: null,
        date: '2099-01-05',
        unitId: id,
        anyTime: false,
        guestCount: 2,
        sourceRequestId: null,
        clientRequestId: id,
      }).success,
    ).toBe(false);
    expect(
      amenityClosurePreviewInputSchema.safeParse({
        amenityId: id,
        startsLocal: '2099-01-05T11:00',
        endsLocal: '2099-01-05T10:00',
      }).success,
    ).toBe(false);
  });

  it('bounds P82 equipment quantities and requires damage evidence', () => {
    expect(
      amenityEquipmentReserveInputSchema.safeParse({
        equipmentId: id,
        reservationId: id,
        quantity: 0,
        clientRequestId: id,
      }).success,
    ).toBe(false);
    expect(
      amenityEquipmentTransitionInputSchema.safeParse({
        equipmentReservationId: id,
        action: 'damaged',
        quantity: 1,
        note: 'Chair arm broken',
        evidencePath: null,
        expectedVersion: 1,
      }).success,
    ).toBe(false);
    expect(
      amenityEquipmentTransitionInputSchema.safeParse({
        equipmentReservationId: id,
        action: 'damaged',
        quantity: 1,
        note: 'Chair arm broken',
        evidencePath: `${id}/amenity-equipment/${id}.jpg`,
        expectedVersion: 1,
      }).success,
    ).toBe(true);
    expect(
      amenityDamageOpenInputSchema.safeParse({
        reservationId: id,
        amountRupees: '20.00',
        evidencePath: '',
        reason: 'Broken chair',
        clientRequestId: id,
      }).success,
    ).toBe(false);
  });

  it('accepts offset cancellation timestamps from the amenity RPC', () => {
    expect(
      amenityBookingSchema.parse({
        id,
        amenity_id: id,
        amenity_name: 'Demo Clubhouse',
        unit_number: 'A-01B',
        starts_at: '2026-12-17T12:30:00+00:00',
        ends_at: '2026-12-17T14:30:00+00:00',
        guest_count: 8,
        fee_paise: 0,
        rules_snapshot: 'Synthetic booking rules',
        status: 'cancelled',
        cancel_reason: 'Synthetic schedule change',
        cancelled_at: '2026-12-06T18:30:00+00:00',
        cancelled_by_name: 'Demo Resident 1',
        can_cancel: false,
        deposit: null,
      }).cancelled_at,
    ).toBe('2026-12-06T18:30:00+00:00');
  });

  it('requires a typed enabled source and bounded local facility event details', () => {
    const input = {
      sourceType: 'amenity_booking',
      sourceId: id,
      activityKind: 'use',
      occurredAtLocal: '2026-11-22T18:30',
      note: 'Clubhouse used for the booked event.',
      clientRequestId: id,
    };
    expect(amenityActivityInputSchema.safeParse(input).success).toBe(true);
    expect(
      amenityActivityInputSchema.safeParse({
        ...input,
        sourceType: 'standalone',
      }).success,
    ).toBe(false);
    expect(
      amenityActivityInputSchema.safeParse({
        ...input,
        occurredAtLocal: '2026-11-22 18:30',
      }).success,
    ).toBe(false);
  });
});
