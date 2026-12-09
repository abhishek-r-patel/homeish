// Verify committee staff reads do not request resident/admin-only unit data.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({
  buildRequestContext: vi.fn(),
  readStaff: vi.fn(),
  readStaffNotes: vi.fn(),
  readStaffTimezone: vi.fn(),
  readStaffUnits: vi.fn(),
  signStaffPhotos: vi.fn(),
}));
vi.mock('../../src/core/tenancy/request-context', () => ({
  buildRequestContext: mocks.buildRequestContext,
}));
vi.mock('../../src/modules/staff/server/queries', () => ({
  readStaff: mocks.readStaff,
  readStaffAttendance: vi.fn(),
  readStaffNotes: mocks.readStaffNotes,
  readStaffRegistrationSettings: vi.fn(),
  readStaffTimezone: mocks.readStaffTimezone,
  readStaffUnits: mocks.readStaffUnits,
  staffRpc: vi.fn(),
}));
vi.mock('../../src/modules/staff/server/operation-context', () => ({
  getStaffOperationContext: vi.fn(),
  parseStaffInput: vi.fn(),
  removeStaffPhoto: vi.fn(),
  signStaffPhotos: mocks.signStaffPhotos,
  verifyStaffPhoto: vi.fn(),
}));
vi.mock('../../src/core/modules/setting-access', () => ({
  canAdminEditAllModuleSettings: vi.fn(),
}));

import { getStaffWorkspace } from '../../src/modules/staff/server/management-operations';

describe('staff workspace reads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.buildRequestContext.mockResolvedValue({
      enabledModules: new Set(['core', 'staff']),
      isDeveloper: false,
      roles: ['committee'],
      societyId: '00000000-0000-4000-8000-000000000001',
      societyStatus: 'active',
    });
    mocks.readStaff.mockResolvedValue([
      {
        id: '00000000-0000-4000-8000-000000000002',
        staff_type: 'society',
      },
    ]);
    mocks.readStaffNotes.mockResolvedValue([]);
    mocks.readStaffTimezone.mockResolvedValue('Asia/Kolkata');
    mocks.readStaffUnits.mockRejectedValue(new Error('Committee units denied'));
    mocks.signStaffPhotos.mockResolvedValue([]);
  });

  it('lets committee load society staff without calling the unit list', async () => {
    const workspace = await getStaffWorkspace();

    expect(mocks.readStaffUnits).not.toHaveBeenCalled();
    expect(workspace.units).toEqual([]);
    expect(workspace.canManage).toBe(false);
    expect(workspace.canReadNotes).toBe(true);
  });
});
