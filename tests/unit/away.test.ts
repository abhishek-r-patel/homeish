// Verify finite recurrence, invalid dates and the continuous Away boundary.
import { describe, expect, it } from 'vitest';
import { previewAwaySchedule } from '../../src/core/away/schedule';
import {
  awayScheduleInputSchema,
  awayVisitInputSchema,
} from '../../src/core/away/schemas';

const ID = '7f0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d';

describe('away boundaries', () => {
  it('skips invalid monthly dates without moving them', () => {
    const preview = previewAwaySchedule({
      startDate: '2027-01-31',
      endDate: '2027-03-31',
      startsTime: '09:00',
      endsTime: '10:00',
      timeZone: 'Asia/Kolkata',
      repeatKind: 'monthly',
    });
    expect(preview.periods).toHaveLength(2);
    expect(preview.skippedDates).toContain('2027-02-31');
  });

  it('rejects an occurrence set over 90 continuous days', () => {
    const first = previewAwaySchedule({
      startDate: '2027-01-01',
      endDate: '2027-02-14',
      startsTime: '09:00',
      endsTime: '09:00',
      timeZone: 'UTC',
      repeatKind: 'once',
    });
    expect(() =>
      previewAwaySchedule({
        startDate: '2027-02-14',
        endDate: '2027-04-02',
        startsTime: '09:00',
        endsTime: '09:00',
        timeZone: 'UTC',
        repeatKind: 'once',
        existingPeriods: first.periods,
      }),
    ).toThrow(/90 continuous days/);
    expect(
      previewAwaySchedule({
        startDate: '2027-02-14',
        endDate: '2027-04-02',
        startsTime: '09:00',
        endsTime: '09:00',
        timeZone: 'UTC',
        repeatKind: 'once',
        existingPeriods: first.periods,
        allowExtension: true,
      }).continuousDays,
    ).toBeGreaterThan(90);
    expect(
      awayScheduleInputSchema.safeParse({
        unitId: ID,
        repeatKind: 'once',
        periods: [
          {
            startsAt: '2027-01-01T00:00:00+05:30',
            endsAt: '2027-01-01T00:00:00+05:30',
          },
        ],
        clientRequestId: ID,
      }).success,
    ).toBe(false);
  });

  it('previews multi-day once and explicit ordinal monthly weekdays', () => {
    const once = previewAwaySchedule({
      startDate: '2027-04-01',
      endDate: '2027-04-03',
      startsTime: '09:00',
      endsTime: '18:00',
      timeZone: 'Asia/Kolkata',
      repeatKind: 'once',
    });
    expect(once.periods).toHaveLength(1);
    expect(once.periods[0]?.startsAt).toContain('2027-04-01');
    expect(once.periods[0]?.endsAt).toContain('2027-04-03');
    const monthly = previewAwaySchedule({
      startDate: '2027-01-01',
      endDate: '2027-06-30',
      startsTime: '09:00',
      endsTime: '10:00',
      timeZone: 'Asia/Kolkata',
      repeatKind: 'monthly',
      monthlyMode: 'ordinal',
      monthlyOrdinal: 2,
      monthlyWeekday: 6,
    });
    expect(
      monthly.periods.every(
        ({ startsAt }) => new Date(startsAt).getUTCDay() === 6,
      ),
    ).toBe(true);
    expect(monthly.periods).toHaveLength(6);
  });

  it('requires exactly one target for the selected Away visit kind', () => {
    expect(
      awayVisitInputSchema.safeParse({
        scheduleId: ID,
        periodId: ID,
        visitKind: 'helper',
        targetMembershipId: ID,
        targetStaffId: null,
        preapprovalId: null,
        startsAt: '2027-01-01T10:00:00+05:30',
        endsAt: '2027-01-01T11:00:00+05:30',
        clientRequestId: ID,
      }).success,
    ).toBe(false);
    expect(
      awayVisitInputSchema.safeParse({
        scheduleId: ID,
        periodId: ID,
        visitKind: 'helper',
        targetMembershipId: null,
        targetStaffId: ID,
        preapprovalId: null,
        startsAt: '2027-01-01T10:00:00+05:30',
        endsAt: '2027-01-01T11:00:00+05:30',
        agreementConfirmed: false,
        clientRequestId: ID,
      }).success,
    ).toBe(false);
    expect(
      awayVisitInputSchema.safeParse({
        scheduleId: ID,
        periodId: ID,
        visitKind: 'helper',
        targetMembershipId: null,
        targetStaffId: ID,
        preapprovalId: null,
        startsAt: '2027-01-01T10:00:00+05:30',
        endsAt: '2027-01-01T11:00:00+05:30',
        agreementConfirmed: true,
        clientRequestId: ID,
      }).success,
    ).toBe(true);
  });
});
