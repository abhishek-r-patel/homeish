// Verify resolved request actions stop when the requester window expires.
import { describe, expect, it } from 'vitest';
import { canRequesterChangeResolvedRequest } from '@/modules/service-requests/lifecycle';

describe('service request requester window', () => {
  const resolvedAt = '2026-12-09T09:00:00.000Z';
  const now = new Date('2026-12-11T09:00:00.000Z');

  it('allows resolved and closed requests only until the configured window', () => {
    expect(
      canRequesterChangeResolvedRequest({
        status: 'resolved',
        resolvedAt,
        closedAt: null,
        autoCloseDays: 3,
        now,
      }),
    ).toBe(true);
    expect(
      canRequesterChangeResolvedRequest({
        status: 'closed',
        resolvedAt,
        closedAt: '2026-12-10T09:00:00.000Z',
        autoCloseDays: 3,
        now: new Date('2026-12-13T09:00:01.000Z'),
      }),
    ).toBe(false);
  });

  it('rejects other statuses and missing timestamps', () => {
    expect(
      canRequesterChangeResolvedRequest({
        status: 'open',
        resolvedAt,
        closedAt: null,
        autoCloseDays: 3,
        now,
      }),
    ).toBe(false);
    expect(
      canRequesterChangeResolvedRequest({
        status: 'resolved',
        resolvedAt: null,
        closedAt: null,
        autoCloseDays: 3,
        now,
      }),
    ).toBe(false);
  });
});
