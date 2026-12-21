// Keep resource balances, comparisons and forecasts exact to three decimal places.
import type {
  MeteringResourceLog,
  MeteringResource,
  MeteringResourceUnit,
} from './schemas/resources';

const SCALE = BigInt(1000);
const ZERO = BigInt(0);
const RESOURCE_UNIT_FACTORS: Record<
  MeteringResourceUnit,
  { group: string; factor: bigint }
> = {
  litre: { group: 'liquid', factor: BigInt(1) },
  kilolitre: { group: 'liquid', factor: BigInt(1000) },
  kwh: { group: 'energy', factor: BigInt(1) },
  hour: { group: 'time', factor: BigInt(1) },
  kilogram: { group: 'mass', factor: BigInt(1) },
  tonne: { group: 'mass', factor: BigInt(1000) },
};

function scaled(value: string): bigint {
  if (!/^-?\d{1,11}(?:\.\d{1,3})?$/.test(value)) {
    throw new RangeError('Resource quantities need 0–3 decimal places.');
  }
  const negative = value.startsWith('-');
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const magnitude =
    BigInt(whole ?? '0') * SCALE + BigInt(fraction.padEnd(3, '0'));
  return negative ? -magnitude : magnitude;
}

function absolute(value: bigint) {
  return value < ZERO ? -value : value;
}

function text(value: bigint): string {
  const negative = value < ZERO;
  const magnitude = negative ? -value : value;
  const whole = magnitude / SCALE;
  const fraction = (magnitude % SCALE).toString().padStart(3, '0');
  const trimmed = fraction.replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${trimmed ? `.${trimmed}` : ''}`;
}

export function convertResourceQuantity(
  quantity: string,
  from: MeteringResourceUnit,
  to: MeteringResourceUnit,
) {
  const fromUnit = RESOURCE_UNIT_FACTORS[from];
  const toUnit = RESOURCE_UNIT_FACTORS[to];
  if (fromUnit.group !== toUnit.group) return null;
  const value = scaled(quantity) * fromUnit.factor;
  if (value % toUnit.factor !== ZERO) return null;
  return text(value / toUnit.factor);
}

export function meteringResourceBalance({
  opening,
  received,
  consumed,
}: {
  opening: string;
  received: string;
  consumed: string;
}) {
  const balance = scaled(opening) + scaled(received) - scaled(consumed);
  return {
    opening: text(scaled(opening)),
    received: text(scaled(received)),
    consumed: text(scaled(consumed)),
    balance: text(balance),
    shortage: balance < ZERO ? text(-balance) : '0',
  };
}

export function meteringResourceVariance({
  actual,
  expected,
  thresholdKind,
  threshold,
}: {
  actual: string;
  expected: string;
  thresholdKind: 'manual' | 'absolute' | 'percentage';
  threshold: string | null;
}) {
  const actualValue = scaled(actual);
  const expectedValue = scaled(expected);
  const difference = actualValue - expectedValue;
  const differenceAbsolute = absolute(difference);
  const expectedAbsolute = absolute(expectedValue);
  const percentage =
    expectedAbsolute === ZERO
      ? actualValue === ZERO
        ? '0'
        : null
      : text((differenceAbsolute * BigInt(100) * SCALE) / expectedAbsolute);
  const breached =
    thresholdKind === 'manual' || threshold === null
      ? false
      : thresholdKind === 'absolute'
        ? differenceAbsolute > scaled(threshold)
        : expectedAbsolute === ZERO
          ? actualValue !== ZERO
          : differenceAbsolute * BigInt(100) * SCALE >
            scaled(threshold) * expectedAbsolute;
  return {
    difference: text(difference),
    absoluteDifference: text(differenceAbsolute),
    percentageDifference: percentage,
    breached,
  };
}

export function meteringResourceForecast({
  usage,
  completeDays,
  horizonDays = 30,
  stock,
}: {
  usage: string;
  completeDays: number;
  horizonDays?: 7 | 30;
  stock: string | null;
}) {
  if (!Number.isInteger(completeDays) || completeDays <= 0) {
    return {
      demand: null,
      dailyRate: null,
      depletionDays: null,
      reason: 'Missing complete periods. A forecast is unavailable.',
    } as const;
  }
  const usageValue = scaled(usage);
  const daily = usageValue / BigInt(completeDays);
  if (daily <= ZERO) {
    return {
      demand: '0',
      dailyRate: '0',
      depletionDays: null,
      reason:
        stock === null
          ? 'Zero reviewed use has no stock forecast.'
          : 'No finite depletion date at zero reviewed use.',
    } as const;
  }
  const stockValue = stock === null ? null : scaled(stock);
  const stockIsShort = stockValue !== null && stockValue < ZERO;
  return {
    demand: text(daily * BigInt(horizonDays)),
    dailyRate: text(daily),
    depletionDays:
      stockValue === null
        ? null
        : stockIsShort
          ? '0'
          : text((stockValue * SCALE) / (daily || BigInt(1))),
    reason:
      stockValue === null
        ? 'Stock is not configured; demand only.'
        : stockIsShort
          ? 'Current reviewed stock is already short; dated supply is needed.'
          : 'Forecast excludes estimates and incomplete periods.',
  } as const;
}

export function reviewedResourceUsage(
  logs: readonly MeteringResourceLog[],
  resourceId: string,
) {
  return text(
    logs.reduce((total, log) => {
      if (
        log.resource_id !== resourceId ||
        log.status !== 'confirmed' ||
        log.entry_kind !== 'consumption'
      ) {
        return total;
      }
      return total + scaled(log.quantity);
    }, ZERO),
  );
}

export function meteringResourcePeriodSummary(
  resource: MeteringResource,
  logs: readonly MeteringResourceLog[],
) {
  const confirmed = logs
    .filter(
      (log) => log.resource_id === resource.id && log.status === 'confirmed',
    )
    .sort(
      (left, right) =>
        left.occurred_at.localeCompare(right.occurred_at) ||
        left.id.localeCompare(right.id),
    );
  const levels = confirmed.filter(({ entry_kind }) => entry_kind === 'level');
  const reset = levels
    .filter(({ reset_reason }) => reset_reason !== null)
    .at(-1);
  const openingLevel = reset ?? levels[0] ?? null;
  const opening = openingLevel?.quantity ?? null;
  if (opening === null) {
    return {
      balance: null,
      actualLevel: levels.at(-1)?.quantity ?? null,
      completeDays: 0,
      variance: null,
      received: '0',
      consumed: '0',
    } as const;
  }
  let received = ZERO;
  let consumed = ZERO;
  for (const log of confirmed.slice(
    confirmed.findIndex(({ id }) => id === openingLevel?.id) + 1,
  )) {
    if (log.entry_kind === 'supply' || log.entry_kind === 'receipt') {
      received += scaled(log.quantity);
    } else if (log.entry_kind === 'consumption') {
      consumed += scaled(log.quantity);
    }
  }
  const balance = meteringResourceBalance({
    opening,
    received: text(received),
    consumed: text(consumed),
  });
  const currentLevels = levels.filter(
    (log) => log.occurred_at >= (openingLevel?.occurred_at ?? ''),
  );
  const actualLevel =
    currentLevels.length > 1 ? (currentLevels.at(-1)?.quantity ?? null) : null;
  const dates = new Set(
    confirmed
      .filter((log) => log.occurred_at >= (openingLevel?.occurred_at ?? ''))
      .map(({ local_date }) => local_date),
  );
  const completeDays = dates.size >= 30 ? 30 : dates.size;
  return {
    balance: balance.balance,
    actualLevel,
    completeDays,
    variance:
      actualLevel === null
        ? null
        : meteringResourceVariance({
            actual: actualLevel,
            expected: balance.balance,
            thresholdKind: resource.threshold_kind,
            threshold: resource.threshold_value,
          }),
    received: text(received),
    consumed: text(consumed),
  } as const;
}

export function meteringResourceSupplyScenario({
  stock,
  dailyRate,
  horizonDays,
  supplyQuantity,
  supplyOnDay,
  startsOn,
}: {
  stock: string;
  dailyRate: string;
  horizonDays: 7 | 30;
  supplyQuantity: string;
  supplyOnDay: number;
  startsOn: string;
}) {
  const stockValue = scaled(stock);
  const rate = scaled(dailyRate);
  const supplied = scaled(supplyQuantity);
  if (
    rate <= ZERO ||
    !Number.isInteger(supplyOnDay) ||
    supplyOnDay < 0 ||
    supplyOnDay > horizonDays
  ) {
    return null;
  }
  const dateAfter = (days: number) => {
    const date = new Date(`${startsOn}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const demand = rate * BigInt(horizonDays);
  const beforeSupply = stockValue - rate * BigInt(supplyOnDay);
  const stockAfterSupply = beforeSupply + supplied;
  const afterSupplyDays = horizonDays - supplyOnDay;
  const finalStock = stockAfterSupply - rate * BigInt(afterSupplyDays);
  const shortageBeforeSupply = beforeSupply < ZERO ? -beforeSupply : ZERO;
  const depletion =
    stockValue <= rate * BigInt(supplyOnDay)
      ? Number(stockValue / rate)
      : supplyOnDay + Number(stockAfterSupply / rate);
  return {
    demand: text(demand),
    finalStock: text(finalStock),
    shortage:
      shortageBeforeSupply > ZERO
        ? text(shortageBeforeSupply)
        : finalStock < ZERO
          ? text(-finalStock)
          : '0',
    supplyAfterDepletion: beforeSupply < ZERO,
    depletionOn: dateAfter(Math.max(0, depletion)),
    supplyOn: dateAfter(supplyOnDay),
  };
}

export function meteringResourceUsageWindow(
  logs: readonly MeteringResourceLog[],
  resourceId: string,
  startsOn: string,
  endsOn: string,
) {
  const start = Date.parse(`${startsOn}T00:00:00.000Z`);
  const end = Date.parse(`${endsOn}T00:00:00.000Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    return { usage: '0', completeDays: 0, expectedDays: 0, complete: false };
  }
  const expectedDays = Math.floor((end - start) / 86_400_000) + 1;
  const matched = logs.filter(
    (log) =>
      log.resource_id === resourceId &&
      log.status === 'confirmed' &&
      log.entry_kind === 'consumption' &&
      log.local_date >= startsOn &&
      log.local_date <= endsOn,
  );
  const coveredDays = new Set(matched.map(({ local_date }) => local_date)).size;
  const usage = text(
    matched.reduce((total, log) => total + scaled(log.quantity), ZERO),
  );
  return {
    usage,
    completeDays: coveredDays,
    expectedDays,
    complete: coveredDays === expectedDays,
  };
}

export function isConfirmedCumulativeReset(previous: string, current: string) {
  return scaled(current) < scaled(previous);
}
