// Ensure role shells never fetch private moving details or selectors for status-only screens.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { AppError } from '../../src/core/errors';
import type {
  TenancyPage,
  TenancyWorkspace,
} from '../../src/modules/tenancy/schemas/moves/validation';

const mocks = vi.hoisted(() => ({
  workspace: vi.fn<(includeTargets?: boolean) => Promise<TenancyWorkspace>>(),
  list: vi.fn<() => Promise<TenancyPage>>(),
  detail: vi.fn(),
  progress: vi.fn(),
  handovers: vi.fn(),
  handoverDetail: vi.fn(),
  unitHandovers: vi.fn(),
  transitionReview: vi.fn(),
  transitionFollowups: vi.fn(),
  renewals: vi.fn(),
  applications: vi.fn(),
  permits: vi.fn(),
  outcomes: vi.fn(),
  routeState: vi.fn(() => null),
  workspaceView: vi.fn(() => null),
  moveView: vi.fn(() => null),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../src/modules/tenancy/server/moves/operations', () => ({
  getTenancyWorkspace: mocks.workspace,
  listTenancyMoves: mocks.list,
  getTenancyMove: mocks.detail,
  getTenancyMoveProgress: mocks.progress,
}));
vi.mock(
  '../../src/modules/tenancy/server/transfers/clearance-operations',
  () => ({
    listClearanceHandovers: mocks.handovers,
    getClearanceHandover: mocks.handoverDetail,
  }),
);
vi.mock('../../src/modules/structure/server/handover-operations', () => ({
  getUnitHandoverWorkspace: mocks.unitHandovers,
}));
vi.mock('../../src/modules/tenancy/server/moves/transition-operations', () => ({
  getTransitionReview: mocks.transitionReview,
  getTransitionFollowups: mocks.transitionFollowups,
}));
vi.mock('../../src/modules/tenancy/server/moves/renewal-operations', () => ({
  getMoveTenancyRenewals: mocks.renewals,
}));
vi.mock(
  '../../src/modules/tenancy/server/transfers/application-operations',
  () => ({
    getTenancyApplicationWorkspace: mocks.applications,
  }),
);
vi.mock('../../src/modules/tenancy/server/transfers/permit-operations', () => ({
  getTenancyPermitWorkspace: mocks.permits,
}));
vi.mock('../../src/modules/tenancy/server/transfers/permit-outcomes', () => ({
  getTenancyPermitOutcomes: mocks.outcomes,
}));
vi.mock('../../src/modules/tenancy/components/workspace', () => ({
  TenancyMoveView: mocks.moveView,
}));
vi.mock('../../src/modules/tenancy/components/schedule', () => ({
  TenancyWorkspaceView: mocks.workspaceView,
}));
vi.mock('../../src/modules/tenancy/components/route-state', () => ({
  TenancyRouteState: mocks.routeState,
}));
vi.mock(
  '../../src/modules/tenancy/components/certificate-applications',
  () => ({
    CertificateApplications: () => null,
  }),
);
vi.mock('../../src/modules/tenancy/components/permit-review', () => ({
  PermitReview: () => null,
}));
vi.mock('../../src/modules/tenancy/components/permit-outcomes', () => ({
  PermitOutcomes: () => null,
}));
import {
  TenancyDetailPage,
  TenancyIndexPage,
} from '../../src/modules/tenancy/components/server-pages';

const moveId = 'a0d55fc3-0751-4b79-86c1-5b3e25942392';
const workspace: TenancyWorkspace = {
  today: '2026-11-15',
  timezone: 'Asia/Kolkata',
  unit_label: 'Flat',
  can_manage: false,
  can_create: false,
  can_write: true,
  police_verification_required: false,
  amenity_enabled: false,
  units: [],
  tenants: [],
  occupancies: [],
  bookings: [],
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.workspace.mockResolvedValue(workspace);
  mocks.list.mockResolvedValue({ items: [], total: 0, limit: 25, offset: 0 });
  mocks.progress.mockResolvedValue({
    move_id: moveId,
    version: 3,
    steps: [],
    verification_tracking_enabled: false,
    verification: { status: null, checked_on: null, reference: null },
    agreement: { type: null, starts_on: null, expires_on: null },
  });
  mocks.handovers.mockResolvedValue({
    items: [],
    total: 0,
    limit: 25,
    offset: 0,
  });
  mocks.unitHandovers.mockResolvedValue({
    can_manage: false,
    today: '2026-11-15',
    template: { items: [], version: 0, updated_at: null },
    parties: [],
    moves: [],
    transfer_cases: [],
    readings: [],
    handovers: [],
  });
  mocks.transitionReview.mockResolvedValue({ review_id: null });
  mocks.transitionFollowups.mockResolvedValue([]);
  mocks.renewals.mockResolvedValue({ occupancy_id: moveId, renewals: [] });
  mocks.applications.mockResolvedValue({
    today: '2026-11-15',
    can_manage: false,
    can_apply: false,
    can_write: true,
    occupancies: [],
    rules: [],
    applications: [],
  });
  mocks.permits.mockResolvedValue({
    today: '2026-11-15',
    visitor_enabled: true,
    can_manage: false,
    can_apply: false,
    can_write: true,
    households: [],
    permits: [],
  });
  mocks.outcomes.mockResolvedValue({
    can_manage: false,
    can_inspect: false,
    can_dispute: false,
    my_membership_id: null,
    supervisors: [],
    permits: [],
  });
});

describe('moving screen boundaries', () => {
  it('does not fetch private administrative details for committee members, including an owner with a resident capability', async () => {
    mocks.workspace.mockResolvedValue({ ...workspace, can_create: true });
    const result = await TenancyDetailPage({
      audience: 'management',
      baseHref: '/admin/tenancy',
      params: Promise.resolve({ id: moveId }),
    });
    expect(result).toMatchObject({
      type: mocks.routeState,
      props: { kind: 'denied' },
    });
    expect(mocks.detail).not.toHaveBeenCalled();
    expect(mocks.workspace).toHaveBeenCalledExactlyOnceWith(false);
  });

  it.each(['guard', 'management'] as const)(
    'loads no private selector data for the %s schedule',
    async (audience) => {
      mocks.workspace.mockResolvedValue({
        ...workspace,
        can_create: audience === 'management',
      });
      const result = await TenancyIndexPage({
        audience,
        baseHref: audience === 'guard' ? '/guard/tenancy' : '/admin/tenancy',
        searchParams: Promise.resolve({
          status: 'approved',
          limit: '10',
          offset: '20',
        }),
      });
      const view = (result as ReactElement<{ children: ReactElement[] }>).props
        .children[0]!;
      expect(view.type).toBe(mocks.workspaceView);
      expect(view.props).toMatchObject({ audience, status: 'approved' });
      expect(mocks.workspace).toHaveBeenCalledExactlyOnceWith(false);
      expect(mocks.detail).not.toHaveBeenCalled();
      expect(mocks.list).toHaveBeenCalledWith({
        status: 'approved',
        limit: 10,
        offset: 20,
      });
    },
  );

  it('loads scoped create choices only after writable resident access is confirmed', async () => {
    mocks.workspace.mockResolvedValue({ ...workspace, can_create: true });
    await TenancyIndexPage({
      audience: 'resident',
      baseHref: '/tenancy',
      searchParams: Promise.resolve({}),
    });
    expect(mocks.workspace.mock.calls).toEqual([[false], [true]]);
    mocks.workspace
      .mockClear()
      .mockResolvedValue({ ...workspace, can_create: true, can_write: false });
    await TenancyIndexPage({
      audience: 'resident',
      baseHref: '/tenancy',
      searchParams: Promise.resolve({}),
    });
    expect(mocks.workspace).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('authorises even malformed filters and never turns a disabled module into an empty schedule', async () => {
    mocks.workspace.mockRejectedValue(new AppError('MODULE_DISABLED'));
    const result = await TenancyIndexPage({
      audience: 'resident',
      baseHref: '/tenancy',
      searchParams: Promise.resolve({ limit: '11' }),
    });
    expect(result).toMatchObject({
      type: mocks.routeState,
      props: { kind: 'disabled' },
    });
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('rejects invalid filters and identifiers without issuing the corresponding data reads', async () => {
    const result = await TenancyIndexPage({
      audience: 'resident',
      baseHref: '/tenancy',
      searchParams: Promise.resolve({ offset: '-1' }),
    });
    expect(result).toMatchObject({ props: { kind: 'invalid_filters' } });
    expect(mocks.list).not.toHaveBeenCalled();
    await TenancyDetailPage({
      audience: 'resident',
      baseHref: '/tenancy',
      params: Promise.resolve({ id: 'invalid' }),
    });
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  it('preserves unexpected failures for the shared reference-ID error boundary', async () => {
    const error = new Error('Synthetic database failure');
    mocks.workspace.mockRejectedValue(error);
    await expect(
      TenancyDetailPage({
        audience: 'resident',
        baseHref: '/tenancy',
        params: Promise.resolve({ id: moveId }),
      }),
    ).rejects.toBe(error);
  });
});
