// Verify exact venue statements, percentage shares and separate deposit boundaries.
import { describe, expect, it } from 'vitest';
import {
  venueHourlyPaise,
  venueMonthlyPaise,
  venueRemainingBalance,
  venueSalesSharePaise,
  venueCancellationPaise,
} from '../../src/modules/amenity/venue-pricing';

describe('venue pricing', () => {
  it('calculates session, hourly and monthly examples half up', () => {
    expect(venueHourlyPaise(500, 90)).toBe('750');
    expect(venueMonthlyPaise(300_000, 15, 30, 'active_days')).toBe('150000');
    expect(venueMonthlyPaise(300_000, 15, 30, 'full_month')).toBe('300000');
  });

  it('uses net aggregate sales and bounds later refund credit', () => {
    expect(venueSalesSharePaise(1_800_000, 200_000, 1000)).toBe('160000');
    expect(() => venueSalesSharePaise(1_000, 1_001, 1000)).toThrow(RangeError);
  });

  it('keeps cancellations and disputes separate from overdue money', () => {
    expect(venueCancellationPaise(50_000, true)).toBe('50000');
    expect(venueRemainingBalance('350000', '100000', '50000')).toBe('200000');
    expect(venueRemainingBalance('350000', '350000', '1')).toBe('0');
  });
});
