// Verify the guard visitor screen offers check-in for approved walk-in visitors.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VisitorEntry } from '../../src/modules/visitor/schemas/visitor';

const mocks = vi.hoisted(() => ({
  actions: {
    checkInPreApprovedVisitorAction: vi.fn(),
    checkInVisitorAction: vi.fn(),
    checkOutVisitorAction: vi.fn(),
    createVisitorEntryAction: vi.fn(),
    overrideVisitorAction: vi.fn(),
    validateVisitorCodeAction: vi.fn(),
    recordVisitorLeftAtGateAction: vi.fn(),
  },
  listVisitorEntries: vi.fn(),
}));

vi.mock('../../src/app/(guard)/guard/visitors/actions', () => mocks.actions);
vi.mock('../../src/core/i18n/request-locale', () => ({
  getRequestLocale: async () => 'en',
}));
vi.mock('../../src/modules/guards/server/operations', () => ({
  requireIdentifiedGuard: async () => ({ name: 'Guard One' }),
}));
vi.mock('../../src/modules/visitor/server/operations', () => ({
  getVisitorRealtimeSocietyId: async () => 'society-1',
  getVisitorSettings: async () => ({
    guard_override_allowed: true,
    photo_required: false,
  }),
  getVisitorSocietyTimezone: async () => 'Asia/Kolkata',
  listVisitorEntries: mocks.listVisitorEntries,
  listVisitorUnits: async () => [],
}));
vi.mock('../../src/modules/visitor/components/action-form', () => ({
  VisitorActionForm: ({
    action,
    children,
  }: {
    action: unknown;
    children: ReactNode;
  }) => {
    const name = Object.entries(mocks.actions).find(
      ([, value]) => value === action,
    )?.[0];
    return <form data-action={name}>{children}</form>;
  },
}));
vi.mock('../../src/modules/visitor/components/code-control', () => ({
  VisitorCodeControl: () => null,
}));
vi.mock('../../src/modules/visitor/components/photo-upload', () => ({
  VisitorPhotoUpload: () => null,
}));
vi.mock('../../src/modules/visitor/components/realtime-refresh', () => ({
  VisitorRealtimeRefresh: () => null,
}));

import { GuardVisitorsScreen } from '../../src/modules/visitor/components/guard-screen';

function entry(overrides: Partial<VisitorEntry>): VisitorEntry {
  return {
    checked_in_at: null,
    checked_out_at: null,
    created_at: '2026-12-09T05:00:00.000Z',
    handled_by_guard_id: 'guard-1',
    id: 'entry-1',
    is_blacklisted: false,
    is_overstay: false,
    people_count: 1,
    purpose: 'Guest',
    respond_by: null,
    source: 'walk_in',
    status: 'pending',
    unit_id: 'unit-1',
    vehicle_no: null,
    visitor_name: 'Visitor',
    visitor_phone: null,
    ...overrides,
  };
}

describe('guard visitor screen', () => {
  beforeEach(() => {
    mocks.listVisitorEntries.mockReset();
  });

  it('lists approved visitors with a Check In button', async () => {
    const approved = entry({
      id: 'approved-1',
      status: 'approved',
      visitor_name: 'Asha Approved',
    });
    const left = entry({
      id: 'left-1',
      status: 'checked_out',
      visitor_name: 'Ravi Left',
    });
    mocks.listVisitorEntries.mockImplementation(async (scope: string) =>
      scope === 'today' ? [approved, left] : [],
    );

    const markup = renderToStaticMarkup(await GuardVisitorsScreen());
    const ready = markup.slice(
      markup.indexOf('Ready to Check In'),
      markup.indexOf('Inside Now'),
    );

    expect(ready).toContain('Asha Approved');
    expect(ready).toContain('data-action="checkInVisitorAction"');
    expect(ready).toContain('value="approved-1"');
    expect(ready).toContain('Check In</button>');
    expect(ready).not.toContain('Ravi Left');
  });

  it('shows a calm empty state when nobody is approved', async () => {
    mocks.listVisitorEntries.mockResolvedValue([]);

    const markup = renderToStaticMarkup(await GuardVisitorsScreen());

    expect(markup).toContain('No approved visitors are waiting to come in.');
    expect(markup).not.toContain('data-action="checkInVisitorAction"');
  });
});
