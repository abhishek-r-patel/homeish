// Calculate venue amounts exactly with half-up paise rules and no student-level money.
const ZERO = BigInt(0);

export function venueRoundedShare(
  numerator: string | number | bigint,
  denominator: string | number | bigint,
) {
  const top = BigInt(numerator);
  const bottom = BigInt(denominator);
  if (top < ZERO || bottom <= ZERO) {
    throw new RangeError(
      'Venue shares need nonnegative values and a positive denominator.',
    );
  }
  return ((top + bottom / BigInt(2)) / bottom).toString();
}

export function venueHourlyPaise(ratePaise: number, minutes: number) {
  if (!Number.isSafeInteger(ratePaise) || !Number.isSafeInteger(minutes)) {
    throw new RangeError('Hourly venue input needs safe integer values.');
  }
  return venueRoundedShare(BigInt(ratePaise) * BigInt(minutes), 60);
}

export function venueMonthlyPaise(
  ratePaise: number,
  activeDays: number,
  monthDays: number,
  mode: 'active_days' | 'full_month',
) {
  if (mode === 'full_month') return ratePaise.toString();
  return venueRoundedShare(BigInt(ratePaise) * BigInt(activeDays), monthDays);
}

export function venueSalesSharePaise(
  collectedPaise: number,
  refundPaise: number,
  basisPoints: number,
) {
  if (
    collectedPaise < refundPaise ||
    collectedPaise < 0 ||
    basisPoints < 1 ||
    basisPoints > 10000
  ) {
    throw new RangeError(
      'Venue sales need bounded original collections and a positive rate.',
    );
  }
  return venueRoundedShare(
    BigInt(collectedPaise - refundPaise) * BigInt(basisPoints),
    10000,
  );
}

export function venueCancellationPaise(
  agreedFeePaise: number,
  cancelled: boolean,
) {
  return cancelled ? agreedFeePaise.toString() : '0';
}

export function venueRemainingBalance(
  amountDuePaise: string | number,
  paidPaise: string | number,
  disputedPaise: string | number,
) {
  const remaining =
    BigInt(amountDuePaise) - BigInt(paidPaise) - BigInt(disputedPaise);
  return remaining < ZERO ? '0' : remaining.toString();
}
