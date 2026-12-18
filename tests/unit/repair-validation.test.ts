// Verify repair version, consent, stage and evidence validation at the boundary.
import { describe, expect, it } from 'vitest';
import {
  repairCheckInputSchema,
  repairEstimateAnswerInputSchema,
  repairSourceLinkInputSchema,
  repairStagesInputSchema,
  repairStockInputSchema,
} from '@/modules/service-requests/schemas/repair-validation';

const id = '10000000-0000-4000-8000-000000000001';

describe('repair validation', () => {
  it('requires the only final check on the last stage', () => {
    const base = {
      repairId: id,
      expectedVersion: 2,
      clientRequestId: '10000000-0000-4000-8000-000000000002',
    };
    expect(
      repairStagesInputSchema.safeParse({
        ...base,
        stages: [
          {
            title: 'Repair pipe',
            checkpointRequired: true,
            finalRequired: true,
          },
          {
            title: 'Close wall',
            checkpointRequired: false,
            finalRequired: false,
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      repairStagesInputSchema.safeParse({
        ...base,
        stages: [
          {
            title: 'Repair pipe',
            checkpointRequired: true,
            finalRequired: false,
          },
          {
            title: 'Close wall',
            checkpointRequired: true,
            finalRequired: true,
          },
        ],
      }).success,
    ).toBe(true);
  });

  it('requires a refusal reason and keeps family adult declaration explicit', () => {
    const input = {
      repairId: id,
      estimateId: id,
      reason: null,
      adultDeclaration: false,
      expectedVersion: 1,
      expectedRevision: 1,
      clientRequestId: '10000000-0000-4000-8000-000000000002',
    };
    expect(
      repairEstimateAnswerInputSchema.safeParse({
        ...input,
        decision: 'refused',
      }).success,
    ).toBe(false);
    expect(
      repairEstimateAnswerInputSchema.safeParse({
        ...input,
        decision: 'accepted',
      }).success,
    ).toBe(true);
  });

  it('requires defects for a failed check and none for a pass', () => {
    const input = {
      attemptId: id,
      expectedVersion: 3,
      clientRequestId: '10000000-0000-4000-8000-000000000002',
    };
    expect(
      repairCheckInputSchema.safeParse({
        ...input,
        result: 'fail',
        defects: null,
      }).success,
    ).toBe(false);
    expect(
      repairCheckInputSchema.safeParse({
        ...input,
        result: 'pass',
        defects: 'No issue',
      }).success,
    ).toBe(false);
  });

  it('ties each return to its original issue and keeps invoice links vendor-only', () => {
    const stock = {
      repairId: id,
      itemId: id,
      quantity: 2,
      effectiveDate: '2026-12-18',
      vendor: null,
      purpose: 'Unused return',
      costPaise: null,
      expectedVersion: 2,
      clientRequestId: '10000000-0000-4000-8000-000000000002',
    };
    expect(
      repairStockInputSchema.safeParse({
        ...stock,
        kind: 'in',
        originalIssueTransactionId: null,
      }).success,
    ).toBe(false);
    expect(
      repairStockInputSchema.safeParse({
        ...stock,
        kind: 'in',
        originalIssueTransactionId: id,
      }).success,
    ).toBe(true);
    expect(
      repairSourceLinkInputSchema.safeParse({
        repairId: id,
        sourceKind: 'amc_stop',
        sourceId: id,
        invoiceAllocationId: id,
        expectedVersion: 2,
        clientRequestId: '10000000-0000-4000-8000-000000000002',
      }).success,
    ).toBe(false);
  });
});
