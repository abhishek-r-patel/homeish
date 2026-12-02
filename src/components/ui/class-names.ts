// Merge BoardUI-style state classes without losing Homeish tokens.
import { twMerge } from 'tailwind-merge';

export function cx(...classes: readonly (string | false | null | undefined)[]) {
  return twMerge(classes.filter(Boolean).join(' '));
}
