// Verify gate range, sharing and correction input boundaries.
import { describe, expect, it } from 'vitest';
import {
  gateCorrectionInputSchema,
  gateListInputSchema,
  gateReportInputSchema,
  gateShareInputSchema,
  gateDelegationInputSchema,
} from '../../src/core/gate-activity/schemas';

const ID = '7f0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d';

describe('gate activity boundaries', () => {
  it('rejects an oversized history or report range', () => {
    expect(
      gateListInputSchema.safeParse({
        unitId: ID,
        from: '2025-01-01T00:00:00+05:30',
        to: '2026-01-03T00:00:00+05:30',
        sourceKind: null,
        limit: 50,
        offset: 0,
      }).success,
    ).toBe(false);
    expect(
      gateReportInputSchema.safeParse({
        purpose: 'Review one local gate window.',
        from: '2026-12-01',
        to: '2027-01-01',
        sourceKind: null,
      }).success,
    ).toBe(false);
  });

  it('bounds family history sharing to one year and a named adult', () => {
    expect(
      gateShareInputSchema.safeParse({
        unitId: ID,
        recipientMembershipId: ID,
        startsOn: '2026-01-01',
        endsOn: '2026-12-31',
        clientRequestId: ID,
      }).success,
    ).toBe(true);
    expect(
      gateShareInputSchema.safeParse({
        unitId: ID,
        recipientMembershipId: ID,
        startsOn: '2025-01-01',
        endsOn: '2026-12-31',
        clientRequestId: ID,
      }).success,
    ).toBe(false);
  });

  it('requires a bounded owner delegation revision for profile actions', () => {
    expect(
      gateDelegationInputSchema.safeParse({
        unitId: ID,
        ownerMembershipId: ID,
        active: true,
        expectedVersion: 0,
        clientRequestId: ID,
      }).success,
    ).toBe(true);
    expect(
      gateDelegationInputSchema.safeParse({
        unitId: ID,
        ownerMembershipId: ID,
        active: false,
        expectedVersion: -1,
        clientRequestId: ID,
      }).success,
    ).toBe(false);
  });

  it('requires a source event and reasoned correction', () => {
    expect(
      gateCorrectionInputSchema.safeParse({
        eventId: ID,
        reason: 'The physical exit time is uncertain.',
      }).success,
    ).toBe(true);
    expect(
      gateCorrectionInputSchema.safeParse({
        eventId: ID,
        reason: '',
      }).success,
    ).toBe(false);
  });
});
