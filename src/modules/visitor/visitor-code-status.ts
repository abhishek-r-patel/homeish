// Distinguish visitor codes that are future-dated from codes that already expired.
export function getVisitorCodeStatusSource(
  reason: string | null,
  validFrom: string | null,
  now = Date.now(),
) {
  if (reason === 'expired' && validFrom && Date.parse(validFrom) > now) {
    return 'This visitor code is not valid yet.';
  }
  if (reason === 'expired') return 'This visitor code has expired.';
  if (reason === 'already_used')
    return 'This visitor code has already been used.';
  return null;
}
