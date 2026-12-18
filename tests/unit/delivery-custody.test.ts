// Verify P70 custody validation, state boundaries and settings.
import { describe, expect, it } from 'vitest';
import {
  helperWindowSchema,
  pickupConfirmSchema,
  pickupVerifySchema,
  receivePackageSchema,
} from '@/modules/delivery/schemas/custody';
import { hasPermission } from '@/core/permissions';

describe('delivery custody validation', () => {
  it('preserves leading zeroes and rejects non-six-digit numbers', () => {
    const valid = pickupVerifySchema.parse({
      deskId: '11111111-1111-4111-8111-111111111111',
      unitId: '22222222-2222-4222-8222-222222222222',
      number: '001204',
      entryId: null,
    });
    expect(valid.number).toBe('001204');
    expect(
      pickupVerifySchema.safeParse({ ...valid, number: '1204' }).success,
    ).toBe(false);
  });

  it('requires a checked reference and exactly one collector choice', () => {
    const base = {
      handle: 'a'.repeat(64),
      referenceChecked: true,
      collectorId: null,
      otherName: null,
      clientRequestId: '33333333-3333-4333-8333-333333333333',
    };
    expect(pickupConfirmSchema.safeParse(base).success).toBe(false);
    expect(
      pickupConfirmSchema.safeParse({ ...base, otherName: 'Helper' }).success,
    ).toBe(true);
    expect(
      pickupConfirmSchema.safeParse({
        ...base,
        referenceChecked: false,
        otherName: 'Helper',
      }).success,
    ).toBe(false);
  });

  it('bounds physical receipt and helper windows', () => {
    expect(
      receivePackageSchema.safeParse({
        entryId: '44444444-4444-4444-8444-444444444444',
        reference: 'AB12',
        condition: 'Sealed',
        deskId: '55555555-5555-4555-8555-555555555555',
        shelfId: '66666666-6666-4666-8666-666666666666',
        expectedVersion: 0,
        clientRequestId: '77777777-7777-4777-8777-777777777777',
      }).success,
    ).toBe(true);
    const helper = {
      entryId: '44444444-4444-4444-8444-444444444444',
      endsAt: null,
      clientRequestId: '77777777-7777-4777-8777-777777777777',
    };
    expect(helperWindowSchema.parse(helper).endsAt).toBeNull();
    expect(
      helperWindowSchema.safeParse({ ...helper, endsAt: 'not-a-time' }).success,
    ).toBe(false);
  });

  it('keeps collection guard-only and reports role-scoped', () => {
    expect(hasPermission(['guard'], 'delivery', 'delivery:collect')).toBe(true);
    expect(hasPermission(['resident'], 'delivery', 'delivery:collect')).toBe(
      false,
    );
    expect(hasPermission(['resident'], 'delivery', 'delivery:household')).toBe(
      true,
    );
    expect(hasPermission(['committee'], 'delivery', 'delivery:export')).toBe(
      false,
    );
    expect(hasPermission(['committee'], 'delivery', 'delivery:summary')).toBe(
      true,
    );
  });
});
