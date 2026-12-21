// Verify resident-directory access states and rendering of permission-filtered data.
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/core/errors';

const mocks = vi.hoisted(() => ({
  buildRequestContext: vi.fn(),
  getRequestLocale: vi.fn(),
}));
vi.mock('../../src/modules/directory/server/read-operations', () => ({
  getDirectoryFlats: vi.fn(),
  getDirectoryProtections: vi.fn(),
  getDirectoryEmergencyContacts: vi.fn(),
  getDirectoryMyHouseholds: vi.fn(),
  getDirectoryMyPreferences: vi.fn(),
  getDirectoryVehicles: vi.fn(),
  getDirectoryVisibilityPreview: vi.fn(),
}));
vi.mock('../../src/app/directory/actions', () => ({
  getDirectoryFlatsPageAction: vi.fn(),
  requestDirectoryProtectionAction: vi.fn(),
  objectToDirectoryRemovalAction: vi.fn(),
  renewDirectoryProtectionAction: vi.fn(),
  restoreDirectoryVisibilityAction: vi.fn(),
  deactivateDirectoryEmergencyContactAction: vi.fn(),
  deactivateDirectoryVehicleAction: vi.fn(),
  getDirectoryEmergencyContactsPageAction: vi.fn(),
  getDirectoryVehiclesPageAction: vi.fn(),
  saveDirectoryEmergencyContactAction: vi.fn(),
  saveDirectoryVehicleAction: vi.fn(),
  setDirectoryVisibilityAction: vi.fn(),
}));
vi.mock('../../src/core/tenancy/request-context', () => ({
  buildRequestContext: mocks.buildRequestContext,
}));
vi.mock('../../src/core/i18n/request-locale', () => ({
  getRequestLocale: mocks.getRequestLocale,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/directory',
}));

import ResidentDirectoryPage from '../../src/app/(resident)/directory/page';
import {
  getDirectoryEmergencyContacts,
  getDirectoryFlats,
  getDirectoryMyHouseholds,
  getDirectoryMyPreferences,
  getDirectoryProtections,
  getDirectoryVehicles,
  getDirectoryVisibilityPreview,
} from '../../src/modules/directory/server/read-operations';

describe('resident directory page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.buildRequestContext.mockResolvedValue({ roles: [] });
    mocks.getRequestLocale.mockResolvedValue('en');
  });

  it('renders grouped flat facts without phone links', async () => {
    vi.mocked(getDirectoryFlats).mockResolvedValue({
      items: [
        {
          unit_id: 'a0d55fc3-0751-4b79-86c1-5b3e25942393',
          unit_number: 'A-101',
          occupancy_label: 'Occupied',
          people: [
            {
              membershipId: 'a0d55fc3-0751-4b79-86c1-5b3e25942392',
              name: 'Resident Alpha',
              relationship: 'Owner',
              protected: false,
            },
          ],
          non_resident_owners: [],
        },
        {
          unit_id: 'b0d55fc3-0751-4b79-86c1-5b3e25942393',
          unit_number: 'B-204',
          occupancy_label: 'Occupied · no public listing',
          people: [
            {
              membershipId: null,
              name: '***',
              relationship: '***',
              protected: true,
            },
          ],
          non_resident_owners: [],
        },
      ],
      total: 2,
      limit: 10,
      offset: 0,
    });

    const markup = renderToStaticMarkup(await ResidentDirectoryPage());

    expect(getDirectoryFlats).toHaveBeenCalledWith({
      limit: 10,
      offset: 0,
    });
    expect(markup).toContain('Resident Alpha');
    expect(markup).toContain('B-204');
    expect(markup).toContain('Not shared');
    expect(markup).toContain('***');
    expect(markup).not.toContain('href="tel:');
    expect(markup).toContain('Search by Name or Unit');
  });

  it('distinguishes an empty directory from a failed read', async () => {
    vi.mocked(getDirectoryFlats).mockResolvedValue({
      items: [],
      total: 0,
      limit: 10,
      offset: 0,
    });
    const markup = renderToStaticMarkup(await ResidentDirectoryPage());
    expect(markup).toContain('No Residents to Show');
    expect(markup).toContain('Search by Name or Unit');
  });

  it('renders a fresh linked-flat neighbour preview and restoration choices', async () => {
    const unitId = 'a0d55fc3-0751-4b79-86c1-5b3e25942393';
    mocks.buildRequestContext.mockResolvedValue({ roles: ['resident'] });
    vi.mocked(getDirectoryFlats).mockResolvedValue({
      items: [],
      total: 0,
      limit: 10,
      offset: 0,
    });
    vi.mocked(getDirectoryMyPreferences).mockResolvedValue({
      name_visible: true,
      unit_visible: true,
      phone_visible: false,
    });
    vi.mocked(getDirectoryMyHouseholds).mockResolvedValue([
      {
        unit_id: unitId,
        membership_id: 'a0d55fc3-0751-4b79-86c1-5b3e25942392',
        unit_number: 'A-101',
      },
    ]);
    vi.mocked(getDirectoryVehicles).mockResolvedValue({
      items: [],
      total: 0,
      limit: 10,
      offset: 0,
    });
    vi.mocked(getDirectoryProtections).mockResolvedValue([]);
    vi.mocked(getDirectoryEmergencyContacts).mockResolvedValue({
      items: [],
      total: 0,
      limit: 10,
      offset: 0,
    });
    vi.mocked(getDirectoryVisibilityPreview).mockResolvedValue({
      unitId,
      unitNumber: 'A-101',
      flat: {
        unit_id: unitId,
        unit_number: 'A-101',
        occupancy_label: 'Not verified',
        people: [
          {
            membershipId: null,
            name: '***',
            relationship: '***',
            protected: true,
          },
        ],
        non_resident_owners: [],
      },
      contacts: 'Not shared',
      vehicles: [],
      protections: [
        {
          id: 'd0d55fc3-0751-4b79-86c1-5b3e25942396',
          scopeKind: 'identity',
          reviewOn: '2027-01-20',
          canRestore: true,
        },
      ],
      occupancyStale: true,
      fingerprint: '0123456789abcdef0123456789abcdef',
    });

    const markup = renderToStaticMarkup(await ResidentDirectoryPage());

    expect(markup).toContain('Neighbour View Preview');
    expect(markup).toContain('Directory occupancy evidence is stale');
    expect(markup).toContain('Emergency contacts');
    expect(markup).toContain('Restore Selected Fields');
    expect(markup).toContain('Other protections stay active');
  });

  it('shows the standard module-disabled page for a disabled directory', async () => {
    vi.mocked(getDirectoryFlats).mockRejectedValue(
      new AppError('MODULE_DISABLED'),
    );

    const markup = renderToStaticMarkup(await ResidentDirectoryPage());

    expect(markup).toContain('is not available');
    expect(markup).toContain('Existing information has not been removed.');
    expect(markup).not.toContain('No Residents to Show');
  });

  it('shows denied household access explicitly rather than an empty list', async () => {
    vi.mocked(getDirectoryFlats).mockRejectedValue(new AppError('FORBIDDEN'));

    const markup = renderToStaticMarkup(await ResidentDirectoryPage());

    expect(markup).toContain('role="alert"');
    expect(markup).toContain('Directory Access Is Not Available');
    expect(markup).not.toContain('No Residents to Show');
  });

  it('propagates unexpected failures to the reporting and retry boundary', async () => {
    const failure = new Error('The directory read failed.');
    vi.mocked(getDirectoryFlats).mockRejectedValue(failure);

    await expect(ResidentDirectoryPage()).rejects.toBe(failure);
  });
});
