// Verify P71A schedule, household and statement boundaries before database writes.
import { describe, expect, it } from 'vitest';
import {
  staffCoverProposeInputSchema,
  staffGateDaysInputSchema,
  staffMonthInputSchema,
  staffPatternInputSchema,
  staffPeriodInputSchema,
  staffShiftMarkInputSchema,
} from '../../src/modules/staff/schemas/cover';

const id = 'a0d55fc3-0751-4b79-86c1-5b3e25942392';

describe('P71A staff cover boundaries', () => {
  it('rejects an invalid household date or partial time pair', () => {
    expect(
      staffPeriodInputSchema.safeParse({
        periodId: null,
        linkId: id,
        arrangement: 'temporary',
        startDate: '2026-06-20',
        endDate: '2026-06-19',
        weekdays: [],
        startsAt: '08:00',
        endsAt: null,
        expectedVersion: null,
      }).success,
    ).toBe(false);
  });

  it('keeps a Relief Only pattern separate from usual shifts', () => {
    const base = {
      patternId: null,
      staffId: id,
      teamId: id,
      areaId: null,
      vendorContractId: null,
      mode: 'relief_only',
      weekdays: [],
      startsAt: null,
      endsAt: null,
      fixedWeeklyOff: null,
      flexibleWeeklyOff: true,
      effectiveFrom: '2027-01-01',
      effectiveThrough: null,
    };
    expect(staffPatternInputSchema.safeParse(base).success).toBe(true);
    expect(
      staffPatternInputSchema.safeParse({ ...base, startsAt: '08:00' }).success,
    ).toBe(false);
  });

  it('rejects zero-length cover and partial actual times', () => {
    expect(
      staffCoverProposeInputSchema.safeParse({
        shiftId: id,
        replacementStaffId: id,
        startsAt: '2026-12-18T08:00:00.000Z',
        endsAt: '2026-12-18T08:00:00.000Z',
        reason: 'Cover',
      }).success,
    ).toBe(false);
    expect(
      staffShiftMarkInputSchema.safeParse({
        shiftId: id,
        status: 'present',
        actualStartedAt: '2026-12-18T08:00:00.000Z',
        actualFinishedAt: null,
        reason: null,
      }).success,
    ).toBe(false);
  });

  it('requires a month start and a nonempty stale-preview selection', () => {
    expect(
      staffMonthInputSchema.safeParse({ month: '2026-12-02' }).success,
    ).toBe(false);
    expect(
      staffGateDaysInputSchema.safeParse({
        periodId: id,
        month: '2026-12-01',
        dates: [],
        previewVersion: 'preview-1',
      }).success,
    ).toBe(false);
  });
});
