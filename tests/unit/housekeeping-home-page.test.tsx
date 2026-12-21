// Verify the housekeeping home only shows stock when stock tracking is available.
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  buildRequestContext: vi.fn(),
}));

vi.mock('../../src/core/tenancy/request-context', () => ({
  buildRequestContext: mocks.buildRequestContext,
}));
vi.mock('../../src/core/home/dashboard-reads', () => ({
  getComingUp: async () => [],
}));
vi.mock('../../src/core/home/workspace-operations', () => ({
  getAllowedQuickActions: async () => [],
  getConfiguredQuickActions: async () => [],
}));
vi.mock('../../src/modules/guards/server/operations', () => ({
  listGateContacts: async () => [],
}));
vi.mock('../../src/components/home/dashboard-graphs', () => ({
  ComingUp: () => null,
}));
vi.mock('../../src/components/home/dashboard-sections', () => ({
  QuickActionTiles: () => null,
}));
vi.mock('../../src/modules/guards/components/call-gate', () => ({
  CallGate: () => null,
}));
vi.mock('../../src/modules/housekeeping/components/workspace', () => ({
  InventoryWorkspace: () => <p>Inventory workspace</p>,
}));
vi.mock('../../src/core/duties/operations', () => ({
  getDutyWorkspace: async () => ({
    settings: { enabled: false },
  }),
}));
vi.mock('../../src/modules/amenity/server/operations', () => ({
  getAmenityDamageCases: async () => [],
  getAmenityEquipment: async () => [],
  getAmenityReservations: async () => [],
  getStandaloneAmenityEquipmentHires: async () => [],
}));
vi.mock('../../src/modules/amenity/components/facility-operations', () => ({
  AmenityFacilityOperations: () => null,
}));
vi.mock('../../src/modules/metering/server/resources', () => ({
  getMeteringResourceWorkspace: vi.fn(),
}));
vi.mock('../../src/modules/metering/components/resource-log', () => ({
  MeteringResourceLog: () => null,
}));
vi.mock('../../src/modules/metering/components/seasonal', () => ({
  MeteringSeasonal: () => null,
}));

import HousekeepingPage from '../../src/app/(housekeeping)/housekeeping/page';

async function render(enabledModules: string[]) {
  mocks.buildRequestContext.mockResolvedValue({
    enabledModules: new Set(enabledModules),
    roles: ['hk_supervisor'],
  });
  return renderToStaticMarkup(
    await HousekeepingPage({ searchParams: Promise.resolve({}) }),
  );
}

describe('housekeeping home', () => {
  beforeEach(() => {
    mocks.buildRequestContext.mockReset();
  });

  it('shows the stock workspace when stock tracking is on', async () => {
    expect(await render(['core', 'housekeeping'])).toContain(
      'Inventory workspace',
    );
  });

  it('hides the stock workspace when only Service Requests is on', async () => {
    const markup = await render(['core', 'service_request']);

    expect(markup).toContain('Today’s Work');
    expect(markup).not.toContain('Inventory workspace');
  });
});
