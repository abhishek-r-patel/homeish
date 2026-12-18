// Verify P69 shared-guard unlock inputs without storing a PIN in page data.
import { describe, expect, it } from 'vitest';
import { dutyGuardUnlockInputSchema } from '../../src/core/duties/schemas';

describe('Duty shared guard access', () => {
  it.each(['1234', '123456'])('accepts the existing PIN shape %s', (pin) => {
    expect(dutyGuardUnlockInputSchema.parse({ pin })).toEqual({ pin });
  });

  it.each(['', '123', '1234567', '12ab', ' 1234'])(
    'rejects an invalid PIN shape %s',
    (pin) => {
      expect(() => dutyGuardUnlockInputSchema.parse({ pin })).toThrow();
    },
  );
});
