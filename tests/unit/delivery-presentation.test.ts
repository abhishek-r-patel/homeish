// Verify resident delivery actions only show before the response deadline.
import { describe, expect, it } from 'vitest';
import { isDeliveryAwaitingResidentResponse } from '@/modules/delivery/presentation';

describe('resident delivery response state', () => {
  it('hides expired pending entries while retaining active ones', () => {
    expect(
      isDeliveryAwaitingResidentResponse({
        status: 'pending_response',
        is_response_overdue: false,
      }),
    ).toBe(true);
    expect(
      isDeliveryAwaitingResidentResponse({
        status: 'pending_response',
        is_response_overdue: true,
      }),
    ).toBe(false);
    expect(
      isDeliveryAwaitingResidentResponse({
        status: 'allowed',
        is_response_overdue: false,
      }),
    ).toBe(false);
  });
});
