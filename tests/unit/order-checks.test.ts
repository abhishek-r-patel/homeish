// Verify P74 exact line totals, scales and fixed-order itemisation rules.
import { describe, expect, it } from 'vitest';
import {
  vendorOrderLinesSaveInputSchema,
  vendorOrderLinesConfirmInputSchema,
} from '../../src/modules/vendor/schemas/order-evidence';
import { vendorReceiptInputSchema } from '../../src/modules/vendor/schemas/receipt-evidence';
import { vendorInvoiceSplitSaveInputSchema } from '../../src/modules/vendor/schemas/invoice-match';
import {
  majorWorksCommitmentEventInputSchema,
  majorWorksVariationInputSchema,
} from '../../src/modules/major-works/schemas/commitments';

const base = {
  workOrderId: '4a696d6f-774c-41d1-ae47-6254d4a8f4cf',
  lineSetId: '5a696d6f-774c-41d1-ae47-6254d4a8f4cf',
  expectedOrderVersion: 1,
  expectedLineRevision: 1,
  clientRequestId: '6a696d6f-774c-41d1-ae47-6254d4a8f4cf',
};

describe('P74 order evidence', () => {
  it('requires exact fixed totals without rounding a unit rate', () => {
    expect(
      vendorOrderLinesSaveInputSchema.safeParse({
        ...base,
        orderValuePaise: 10_000,
        lines: [
          {
            kind: 'goods',
            description: 'Chairs',
            unit: 'chair',
            quantityThousandths: 10_000,
            amountPaise: 10_000,
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      vendorOrderLinesSaveInputSchema.safeParse({
        ...base,
        orderValuePaise: 10_000,
        lines: [
          {
            kind: 'goods',
            description: 'Chairs',
            unit: 'chair',
            quantityThousandths: 10_000,
            amountPaise: 9_999,
          },
        ],
      }).success,
    ).toBe(false);
  });

  it('rejects zero quantities and stale confirm versions', () => {
    expect(
      vendorOrderLinesSaveInputSchema.safeParse({
        ...base,
        orderValuePaise: 1,
        lines: [
          {
            kind: 'service',
            description: 'Inspection',
            unit: 'visit',
            quantityThousandths: 0,
            amountPaise: 1,
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      vendorOrderLinesConfirmInputSchema.safeParse({
        lineSetId: base.lineSetId,
        expectedOrderVersion: 0,
        expectedLineRevision: 1,
      }).success,
    ).toBe(false);
  });

  it('requires accepted plus rejected delivery and evidenced returns', () => {
    const lineId = '4a696d6f-774c-41d1-ae47-6254d4a8f4cf';
    const clientRequestId = '5a696d6f-774c-41d1-ae47-6254d4a8f4cf';
    expect(
      vendorReceiptInputSchema.safeParse({
        lineId,
        eventKind: 'goods_delivery',
        deliveredThousandths: 10_000,
        acceptedThousandths: 8_000,
        rejectedThousandths: 2_000,
        clientRequestId,
      }).success,
    ).toBe(true);
    expect(
      vendorReceiptInputSchema.safeParse({
        lineId,
        eventKind: 'goods_return',
        parentEventId: '6a696d6f-774c-41d1-ae47-6254d4a8f4cf',
        returnedThousandths: 2_000,
        clientRequestId,
      }).success,
    ).toBe(false);
  });

  it('requires one complete invoice allocation per line', () => {
    const lineId = '4a696d6f-774c-41d1-ae47-6254d4a8f4cf';
    const allocation = {
      kind: 'order_line' as const,
      lineId,
      quantityThousandths: 1_000,
      amountPaise: 100,
      expectedOrderVersion: 1,
      expectedLineRevision: 1,
    };
    const input = {
      billId: '5a696d6f-774c-41d1-ae47-6254d4a8f4cf',
      expectedBillVersion: 1,
      replacesSetId: null,
      clientRequestId: '6a696d6f-774c-41d1-ae47-6254d4a8f4cf',
      allocations: [allocation],
    };
    expect(vendorInvoiceSplitSaveInputSchema.safeParse(input).success).toBe(
      true,
    );
    expect(
      vendorInvoiceSplitSaveInputSchema.safeParse({
        ...input,
        allocations: [allocation, allocation],
      }).success,
    ).toBe(false);
  });

  it('requires evidenced signed variations and linked hold releases', () => {
    expect(
      majorWorksVariationInputSchema.safeParse({
        orderLinkId: base.workOrderId,
        amountPaise: -100,
        eventOn: '2027-01-01',
        evidenceReference: 'Approval-7',
        reason: 'Revised external scope.',
        clientRequestId: base.clientRequestId,
      }).success,
    ).toBe(true);
    expect(
      majorWorksCommitmentEventInputSchema.safeParse({
        orderLinkId: base.workOrderId,
        eventKind: 'hold_release',
        parentEventId: null,
        amountPaise: 100,
        eventOn: '2027-01-02',
        evidenceReference: 'Release-2',
        reason: 'Release against accepted evidence.',
        warrantyEndOn: null,
        obligation: null,
        clientRequestId: base.clientRequestId,
      }).success,
    ).toBe(false);
  });
});
