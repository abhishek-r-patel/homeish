// Verify private adult and owner-residence input boundaries.
import { describe, expect, it } from 'vitest';
import {
  adultDeclarationInputSchema,
  ownerResidenceDecisionInputSchema,
  ownerResidenceInputSchema,
  ownerResidenceReportInputSchema,
} from '../../src/core/schemas/household-eligibility';

const ID = '7f0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d';

describe('household eligibility boundaries', () => {
  it('keeps adult declaration private and replay-safe', () => {
    expect(
      adultDeclarationInputSchema.parse({
        active: true,
        expectedVersion: 0,
        clientRequestId: ID,
      }),
    ).toMatchObject({ active: true, expectedVersion: 0 });
  });

  it('requires a verified link, state and finite effective date', () => {
    expect(
      ownerResidenceInputSchema.safeParse({
        occupantLinkId: ID,
        proposedState: 'resident',
        effectiveOn: '2027-01-17',
        evidenceReference: null,
        clientRequestId: ID,
      }).success,
    ).toBe(true);
    expect(
      ownerResidenceDecisionInputSchema.safeParse({
        occupantLinkId: ID,
        state: 'unknown',
        effectiveOn: '2027-01-17',
        evidenceReference: null,
        expectedVersion: 0,
      }).success,
    ).toBe(false);
  });

  it('requires a reasoned, current pause request', () => {
    expect(
      ownerResidenceReportInputSchema.safeParse({
        occupantLinkId: ID,
        reason: 'The dated owner link needs correction.',
        expectedVersion: 3,
      }).success,
    ).toBe(true);
    expect(
      ownerResidenceReportInputSchema.safeParse({
        occupantLinkId: ID,
        reason: '',
        expectedVersion: 3,
      }).success,
    ).toBe(false);
  });
});
