// Verify P62 chart shaping keeps report values exact and failure states honest.
import { describe, expect, it } from 'vitest';
import {
  collectionComparisonData,
  collectionRingData,
  collectionTrendData,
  serviceRequestStageData,
} from '../../src/components/ui/chart-data';
import type { BillingMonthlyCollectionRow } from '../../src/modules/billing/schemas/collection-validation';

function row(
  month: string,
  billedPaise: string,
  collectedPaise: string,
  collectionPercent: number | null,
): BillingMonthlyCollectionRow {
  return {
    bill_count: 1,
    billed_paise: billedPaise,
    collected_paise: collectedPaise,
    collection_percent: collectionPercent,
    month,
    net_billed_paise: billedPaise,
    waived_paise: '0',
  };
}

describe('P62 chart data', () => {
  it('keeps paise and month values exact in trend and comparison series', () => {
    const rows = [row('2026-10-01', '12345', '6789', 55)];
    expect(collectionTrendData(rows)).toEqual([
      { amount: 67.89, month: '2026-10-01' },
    ]);
    expect(collectionComparisonData(rows)).toEqual([
      {
        billed: 123.45,
        collected: 67.89,
        month: '2026-10-01',
      },
    ]);
  });

  it('builds the current collection ring and period change without a false zero', () => {
    expect(collectionRingData([])).toBeNull();
    expect(
      collectionRingData([
        row('2026-10-01', '10000', '4000', 40),
        row('2026-11-01', '10000', '6500', 65),
      ]),
    ).toEqual({
      billedPaise: BigInt(10000),
      change: 25,
      collectedPaise: BigInt(6500),
      month: '2026-11-01',
      percent: 65,
    });
    expect(collectionRingData([row('2026-11-01', '0', '0', null)])).toEqual({
      billedPaise: BigInt(0),
      change: null,
      collectedPaise: BigInt(0),
      month: '2026-11-01',
      percent: null,
    });
  });

  it('derives open request stages from the existing report totals', () => {
    expect(
      serviceRequestStageData({ logged: 12, rejected: 2, resolved: 7 }),
    ).toEqual({ open: 3, rejected: 2, resolved: 7 });
    expect(
      serviceRequestStageData({ logged: 2, rejected: 1, resolved: 2 }),
    ).toEqual({ open: 0, rejected: 1, resolved: 2 });
  });
});
