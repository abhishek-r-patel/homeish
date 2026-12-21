// Verify exact campaign settlement without treating pledges or deposits as collected money.
import { describe, expect, it } from 'vitest';
import {
  campaignDispositionRemaining,
  campaignRestrictedBalance,
} from '../../src/modules/event/campaign-math';
import {
  campaignContributionInputSchema,
  campaignDispositionInputSchema,
  campaignInputSchema,
  campaignRecognitionWithdrawInputSchema,
} from '../../src/modules/event/schemas/campaigns';

const ID = '7f0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d';

describe('campaign settlement', () => {
  it('keeps verified collections, spend and external refunds exact', () => {
    expect(
      campaignRestrictedBalance({
        donationsPaise: 1_500_000,
        sponsorshipPaise: 1_000_000,
        ticketPaise: 500_000,
        spentPaise: 2_400_000,
        refundPaise: 100_000,
      }),
    ).toBe('500000');
    expect(campaignDispositionRemaining('500000', 200_000)).toBe('300000');
  });

  it('rejects unsafe or negative money rather than inferring an empty balance', () => {
    expect(() =>
      campaignRestrictedBalance({
        donationsPaise: -1,
        sponsorshipPaise: 0,
        ticketPaise: 0,
        spentPaise: 0,
        refundPaise: 0,
      }),
    ).toThrow(RangeError);
  });
});

describe('campaign boundaries', () => {
  it('requires event scope to name an event and block scope to choose blocks', () => {
    const base = {
      campaignId: null,
      eventId: null,
      title: 'Water tank cleaning',
      purpose: 'Clean and inspect the society tank.',
      audienceScope: 'event',
      blockIds: [],
      targetPaise: 500_000,
      budgetPaise: 400_000,
      restrictedTerms: 'Use only for the dated tank-cleaning programme.',
      venueLabel: null,
      expectedVersion: null,
      clientRequestId: ID,
    };
    expect(campaignInputSchema.safeParse(base).success).toBe(false);
    expect(
      campaignInputSchema.safeParse({
        ...base,
        audienceScope: 'all',
        eventId: null,
      }).success,
    ).toBe(true);
  });

  it('keeps in-kind support cashless and requires authority plus consent for reassignment', () => {
    expect(
      campaignContributionInputSchema.safeParse({
        campaignId: ID,
        supportKind: 'in_kind',
        counterparty: 'Volunteer team',
        amountPaise: 0,
        externalReference: null,
        evidenceReference: 'private-proof',
        description: 'Twenty donated chairs for the programme.',
        recognitionEnabled: true,
        clientRequestId: ID,
      }).success,
    ).toBe(true);
    expect(
      campaignDispositionInputSchema.safeParse({
        campaignId: ID,
        dispositionKind: 'reassign',
        amountPaise: 1000,
        authorityReference: 'AGM decision 2026-12-19',
        consentReference: null,
        reason: 'Move the surplus to the same documented purpose.',
        clientRequestId: ID,
      }).success,
    ).toBe(false);
    expect(
      campaignContributionInputSchema.safeParse({
        campaignId: ID,
        supportKind: 'sponsorship',
        counterparty: 'Synthetic sponsor',
        amountPaise: 1000,
        externalReference: 'sponsor-ref',
        evidenceReference: 'consent-proof',
        description: 'External sponsorship under the campaign terms.',
        recognitionEnabled: false,
        clientRequestId: ID,
      }).success,
    ).toBe(true);
    expect(
      campaignRecognitionWithdrawInputSchema.safeParse({
        contributionId: ID,
        expectedVersion: 2,
      }).success,
    ).toBe(true);
  });
});
