// Verify gate labels, dialable phone values and the three-number limit.
import { describe, expect, it } from 'vitest';
import {
  gateContactPhoneSchema,
  gateContactsSchema,
} from '../../src/modules/guards/server/gate-contacts';

describe('gate contacts', () => {
  it.each(['+91 98765-43210', '112', '0123 4567 89'])(
    'accepts a dialable number: %s',
    (value) => {
      expect(gateContactPhoneSchema.safeParse(value).success).toBe(true);
    },
  );

  it.each(['--', '+ -', '12', '1234567890123456', 'phone123'])(
    'rejects a non-dialable number: %s',
    (value) => {
      expect(gateContactPhoneSchema.safeParse(value).success).toBe(false);
    },
  );

  it('limits a saved list to three ordered named contacts', () => {
    const contacts = [0, 1, 2].map((sort_order) => ({
      label: `Gate ${sort_order + 1}`,
      phone: `100${sort_order}`,
      sort_order,
    }));
    expect(gateContactsSchema.safeParse(contacts).success).toBe(true);
    expect(
      gateContactsSchema.safeParse([
        ...contacts,
        { label: 'Gate 4', phone: '1003', sort_order: 3 },
      ]).success,
    ).toBe(false);
  });
});
