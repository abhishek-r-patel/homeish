// Verify fixed AMC plan input and immutable ordered date results.
import { describe, expect, it } from 'vitest';
import {
  amcServicePlanConfirmInputSchema,
  amcServiceVisitInputSchema,
  amcServiceAttemptReviewInputSchema,
  amcServicePlanPreviewInputSchema,
  amcServicePlanPreviewSchema,
} from '../../src/modules/amc/schemas/service-plan';

describe('fixed AMC service plan', () => {
  it('accepts a bounded future preview request', () => {
    expect(
      amcServicePlanPreviewInputSchema.parse({
        contractId: '4a696d6f-774c-41d1-ae47-6254d4a8f4cf',
        firstDueDate: '2027-01-15',
        servicesPerYear: 4,
        noticeDays: 30,
      }),
    ).toMatchObject({ servicesPerYear: 4, noticeDays: 30 });
    expect(
      amcServicePlanPreviewInputSchema.safeParse({
        contractId: '4a696d6f-774c-41d1-ae47-6254d4a8f4cf',
        firstDueDate: '2027-01-15',
        servicesPerYear: 13,
        noticeDays: 30,
      }).success,
    ).toBe(false);
  });

  it('rejects reordered or duplicate preview dates', () => {
    const base = {
      contract_id: '4a696d6f-774c-41d1-ae47-6254d4a8f4cf',
      contract_version: '2026-12-18T09:00:00+05:30',
      today: '2026-12-18',
      first_due_date: '2027-01-15',
      frequency: 4,
      notice_days: 30,
      notice_deadline: '2027-12-01',
      assets: [],
    };
    expect(
      amcServicePlanPreviewSchema.safeParse({
        ...base,
        dates: ['2027-01-15', '2027-04-16', '2027-07-17', '2027-10-16'],
      }).success,
    ).toBe(true);
    expect(
      amcServicePlanPreviewSchema.safeParse({
        ...base,
        dates: ['2027-01-15', '2027-01-15'],
      }).success,
    ).toBe(false);
  });

  it('requires either one contract-wide stop or a distinct asset scope', () => {
    const base = {
      contractId: '4a696d6f-774c-41d1-ae47-6254d4a8f4cf',
      firstDueDate: '2027-01-15',
      servicesPerYear: 4,
      noticeDays: 30,
      dates: ['2027-01-15', '2027-04-16'],
      expectedContractVersion: '2026-12-18T09:00:00+05:30',
      clientRequestId: '5a696d6f-774c-41d1-ae47-6254d4a8f4cf',
    };
    expect(
      amcServicePlanConfirmInputSchema.safeParse({
        ...base,
        contractWide: true,
        assetIds: [],
      }).success,
    ).toBe(true);
    expect(
      amcServicePlanConfirmInputSchema.safeParse({
        ...base,
        contractWide: true,
        assetIds: ['6a696d6f-774c-41d1-ae47-6254d4a8f4cf'],
      }).success,
    ).toBe(false);
    expect(
      amcServicePlanConfirmInputSchema.safeParse({
        ...base,
        contractWide: false,
        assetIds: ['6a696d6f-774c-41d1-ae47-6254d4a8f4cf'],
      }).success,
    ).toBe(true);
  });

  it('records one shared report against unique stops only', () => {
    const base = {
      roundId: '4a696d6f-774c-41d1-ae47-6254d4a8f4cf',
      visitDate: '2026-12-18',
      summary: 'Service completed.',
      technician: 'Technician',
      clientRequestId: '5a696d6f-774c-41d1-ae47-6254d4a8f4cf',
    };
    const stopId = '6a696d6f-774c-41d1-ae47-6254d4a8f4cf';
    expect(
      amcServiceVisitInputSchema.safeParse({
        ...base,
        stops: [
          { stopId, workState: 'completed', detail: 'Done' },
          { stopId, workState: 'partial', detail: 'Again' },
        ],
      }).success,
    ).toBe(false);
    expect(
      amcServiceVisitInputSchema.safeParse({
        ...base,
        stops: [{ stopId, workState: 'completed', detail: null }],
      }).success,
    ).toBe(true);
  });

  it('requires reason and an active owner for disputed stop follow-up', () => {
    const base = {
      attemptId: '4a696d6f-774c-41d1-ae47-6254d4a8f4cf',
    };
    expect(
      amcServiceAttemptReviewInputSchema.safeParse({
        ...base,
        decision: 'accepted',
      }).success,
    ).toBe(true);
    expect(
      amcServiceAttemptReviewInputSchema.safeParse({
        ...base,
        decision: 'disputed',
      }).success,
    ).toBe(false);
    expect(
      amcServiceAttemptReviewInputSchema.safeParse({
        ...base,
        decision: 'disputed',
        reason: 'The leak remains.',
        responsibleMembershipId: '5a696d6f-774c-41d1-ae47-6254d4a8f4cf',
        followUpOn: '2027-01-01',
      }).success,
    ).toBe(true);
  });
});
