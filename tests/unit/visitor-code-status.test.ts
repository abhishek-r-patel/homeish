// Verify gate-code messages distinguish future validity from expiry.
import { describe, expect, it } from 'vitest';
import { getVisitorCodeStatusSource } from '../../src/modules/visitor/visitor-code-status';

describe('visitor code status copy', () => {
  it('distinguishes a future window from an expired code', () => {
    const now = Date.parse('2026-12-09T04:30:00.000Z');

    expect(
      getVisitorCodeStatusSource('expired', '2026-12-09T04:30:01.000Z', now),
    ).toBe('This visitor code is not valid yet.');
    expect(
      getVisitorCodeStatusSource('expired', '2026-12-09T04:29:59.000Z', now),
    ).toBe('This visitor code has expired.');
    expect(
      getVisitorCodeStatusSource('permit_unavailable', null, now),
    ).toContain('current renovation permit');
  });
});
