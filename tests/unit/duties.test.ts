// Verify Core Duties input boundaries before any database call.
import { describe, expect, it } from 'vitest';
import {
  dutySeriesInputSchema,
  dutySettingsInputSchema,
  dutySettingsSchema,
} from '../../src/core/duties/schemas';
import { DUTY_STARTERS } from '../../src/core/duties/templates';

describe('Duty settings validation', () => {
  it('accepts a distinct nonempty workweek and a local 24-hour time', () => {
    expect(
      dutySettingsInputSchema.parse({
        enabled: true,
        workweek: [1, 2, 3, 4, 5, 6],
        dueTime: '17:00',
        sharedProofView: false,
        expectedVersion: 0,
        clientRequestId: '4f05ab7e-17d6-4d74-8a8b-3b37304c86a1',
      }),
    ).toEqual({
      enabled: true,
      workweek: [1, 2, 3, 4, 5, 6],
      dueTime: '17:00',
      sharedProofView: false,
      expectedVersion: 0,
      clientRequestId: '4f05ab7e-17d6-4d74-8a8b-3b37304c86a1',
    });
  });

  it.each([
    { workweek: [] },
    { workweek: [1, 1] },
    { workweek: [0, 1] },
    { workweek: [1, 8] },
    { dueTime: '5:00' },
    { dueTime: '24:00' },
    { expectedVersion: -1 },
  ])('rejects invalid settings', (invalid) => {
    expect(() =>
      dutySettingsInputSchema.parse({
        enabled: true,
        workweek: [1, 2, 3, 4, 5, 6],
        dueTime: '17:00',
        sharedProofView: false,
        expectedVersion: 0,
        clientRequestId: '4f05ab7e-17d6-4d74-8a8b-3b37304c86a1',
        ...invalid,
      }),
    ).toThrow();
  });

  it('does not accept an old or extra database field', () => {
    expect(() =>
      dutySettingsSchema.parse({
        enabled: false,
        workweek: [1, 2, 3],
        due_time: '17:00',
        shared_proof_view: false,
        version: 1,
        secret: 'nope',
      }),
    ).toThrow();
  });

  it('ships exactly fifteen editable starters', () => {
    expect(DUTY_STARTERS).toHaveLength(15);
    expect(new Set(DUTY_STARTERS.map((starter) => starter.title)).size).toBe(
      15,
    );
  });

  it('requires a backup for automatic cover and a reviewer for review mode', () => {
    const schedule = {
      kind: 'weekdays',
      startDate: '2027-01-01',
      endDate: null,
      weekdays: [1, 2, 3, 4, 5, 6],
      dueTime: '17:00',
      holiday: 'keep',
    } as const;
    const base = {
      title: 'Check the pump',
      location: null,
      instructions: 'Record the pump status.',
      schedule,
      worker: {
        kind: 'membership',
        id: '4f05ab7e-17d6-4d74-8a8b-3b37304c83f0',
      },
      backup: null,
      reviewerMembershipId: null,
      coverMode: 'automatic',
      proofRule: 'none',
      reviewMode: 'review',
      expectedRevision: 0,
      clientRequestId: '4f05ab7e-17d6-4d74-8a8b-3b37304c86a2',
    };
    const issues = dutySeriesInputSchema.safeParse(base);
    expect(issues.success).toBe(false);
    if (!issues.success) {
      expect(issues.error.issues.map((issue) => issue.path[0])).toEqual(
        expect.arrayContaining(['backup', 'reviewerMembershipId']),
      );
    }
  });
});
