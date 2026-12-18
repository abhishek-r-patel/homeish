// Verify P71A household copy, privacy and ended-arrangement controls.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HouseholdHelperHistory } from '../../src/modules/staff/components/visit-month';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('../../src/app/(resident)/staff/actions', () => ({
  endStaffPeriodAction: vi.fn(),
  flagStaffGateErrorAction: vi.fn(),
  markStaffGateDaysAction: vi.fn(),
  pauseStaffPeriodAction: vi.fn(),
  saveStaffPeriodAction: vi.fn(),
  setStaffServiceDayAction: vi.fn(),
}));

const id = 'a0d55fc3-0751-4b79-86c1-5b3e25942392';
const period = {
  id,
  staff_id: id,
  staff_name: 'Synthetic Helper',
  staff_phone: '+15550000100',
  link_id: id,
  unit_id: id,
  unit_label: 'A-101',
  arrangement: 'regular' as const,
  start_date: '2026-01-01',
  end_date: null,
  weekdays: [1, 2, 3],
  starts_at: '08:00:00',
  ends_at: '16:00:00',
  status: 'ended' as const,
  version: 1,
};
const month = {
  month: '2026-12-01',
  visits: [
    {
      id,
      entry_at: '2026-12-18T03:00:00.000Z',
      exit_at: null,
      guard_in: 'Guard',
      guard_out: null,
    },
  ],
  service_days: [],
};
const preview = {
  month: '2026-12-01',
  version: 'preview',
  days: [
    {
      date: '2026-12-18',
      entry_count: 1,
      already_recorded: false,
      recorded_status: null,
    },
  ],
};

describe('P71A household helper history', () => {
  it('keeps eligible history but hides call and new admission controls after end', () => {
    const html = renderToStaticMarkup(
      <HouseholdHelperHistory
        month={month}
        period={period}
        preview={preview}
        today="2026-12-18"
      />,
    );
    expect(html).toContain('Entered the society');
    expect(html).toContain('Download own-flat CSV');
    expect(html).not.toContain('Call Helper');
    expect(html).not.toContain('End Helper for This Flat');
  });
});
