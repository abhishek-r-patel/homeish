// Verify name-only gates receive counts but no named arrivals.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GateBriefing } from '@/components/home/gate-briefing';

describe('gate shift briefing', () => {
  it('does not render arrival names on a count-only gate', () => {
    const html = renderToStaticMarkup(
      <GateBriefing
        briefing={{
          identified: true,
          named: false,
          counts: {
            expectedNow: 2,
            laterToday: 1,
            parcelsWaiting: 3,
            overdue: 1,
          },
          arrivals: [],
        }}
        locale="en"
      />,
    );
    expect(html).toContain('Shift Briefing');
    expect(html).toContain('This gate identity can see counts only.');
    expect(html).not.toContain('Synthetic Guest');
  });

  it('renders authorised arrival names without visitor codes', () => {
    const html = renderToStaticMarkup(
      <GateBriefing
        briefing={{
          identified: true,
          named: true,
          counts: {
            expectedNow: 1,
            laterToday: 0,
            parcelsWaiting: 0,
            overdue: 0,
          },
          arrivals: [
            {
              kind: 'visitor',
              name: 'Synthetic Guest',
              unit: 'A · 101',
              startsAt: '2026-12-18T08:00:00.000Z',
              endsAt: '2026-12-18T12:00:00.000Z',
            },
          ],
        }}
        locale="en"
      />,
    );
    expect(html).toContain('Synthetic Guest');
    expect(html).toContain('Check pass before entry');
    expect(html).not.toContain('001204');
  });
});
