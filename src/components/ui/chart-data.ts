// Shape existing report values for the P62 chart cards without changing the queries.
import type { BillingMonthlyCollectionRow } from '@/modules/billing/schemas/collection-validation';

export function collectionTrendData(
  rows: readonly BillingMonthlyCollectionRow[],
) {
  return rows.map((row) => ({
    month: row.month,
    amount: Number(BigInt(row.collected_paise)) / 100,
  }));
}

export function collectionComparisonData(
  rows: readonly BillingMonthlyCollectionRow[],
) {
  return rows.map((row) => ({
    month: row.month,
    billed: Number(BigInt(row.net_billed_paise)) / 100,
    collected: Number(BigInt(row.collected_paise)) / 100,
  }));
}

export function collectionRingData(
  rows: readonly BillingMonthlyCollectionRow[],
) {
  const current = rows.at(-1);
  if (!current) {
    return null;
  }
  const previous = rows.at(-2);
  const billedPaise = BigInt(current.net_billed_paise);
  const collectedPaise = BigInt(current.collected_paise);
  const percent =
    billedPaise === BigInt(0)
      ? null
      : Number(
          (collectedPaise * BigInt(1000) + billedPaise / BigInt(2)) /
            billedPaise,
        ) / 10;
  const change =
    percent === null || previous?.collection_percent == null
      ? null
      : percent - previous.collection_percent;

  return {
    billedPaise,
    collectedPaise,
    percent,
    change,
    month: current.month,
  };
}

export function serviceRequestStageData(totals: {
  logged: number;
  rejected: number;
  resolved: number;
}) {
  return {
    open: Math.max(0, totals.logged - totals.resolved - totals.rejected),
    rejected: totals.rejected,
    resolved: totals.resolved,
  };
}
