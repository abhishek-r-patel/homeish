// Keep campaign totals exact and exclude unpaid pledges and held deposits from cash.
const ZERO = BigInt(0);

export function campaignRestrictedBalance({
  donationsPaise,
  sponsorshipPaise,
  ticketPaise,
  spentPaise,
  refundPaise,
}: {
  donationsPaise: number;
  sponsorshipPaise: number;
  ticketPaise: number;
  spentPaise: number;
  refundPaise: number;
}) {
  const values = [
    donationsPaise,
    sponsorshipPaise,
    ticketPaise,
    spentPaise,
    refundPaise,
  ];
  if (values.some((value) => !Number.isSafeInteger(value) || value < 0)) {
    throw new RangeError('Campaign money uses nonnegative safe integer paise.');
  }
  return (
    BigInt(donationsPaise) +
    BigInt(sponsorshipPaise) +
    BigInt(ticketPaise) -
    BigInt(spentPaise) -
    BigInt(refundPaise)
  ).toString();
}

export function campaignDispositionRemaining(
  restrictedPaise: string,
  disposedPaise: number,
) {
  const restricted = BigInt(restrictedPaise);
  if (restricted < ZERO || !Number.isSafeInteger(disposedPaise)) {
    throw new RangeError('Campaign balances need safe nonnegative paise.');
  }
  const remaining = restricted - BigInt(disposedPaise);
  return remaining < ZERO ? '0' : remaining.toString();
}
