// Verify P71A personal push controls preserve inbox-only behaviour.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { StaffAlerts } from '../../src/components/notifications/staff-alerts';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('../../src/app/notifications/actions', () => ({
  setStaffAlertAction: vi.fn(),
  resetStaffAlertsAction: vi.fn(),
}));

describe('P71A Staff alert controls', () => {
  it('renders push-only resident and internal topics with saved state', () => {
    const html = renderToStaticMarkup(
      <StaffAlerts
        topics={[
          { topic: 'staff_helper_visit', push_enabled: true },
          { topic: 'staff_attendance_review', push_enabled: false },
        ]}
      />,
    );
    expect(html).toContain('Push only');
    expect(html).toContain('Inbox messages continue');
    expect(html).toContain('Household helper gate entry and exit');
    expect(html).toContain('Attendance discrepancies and month review');
    expect(html).toContain('Reset Staff Push Defaults');
  });
});
