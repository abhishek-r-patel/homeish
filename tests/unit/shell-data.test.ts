// Verify the society shell's optional contact projection and fallback.
import { describe, expect, it, vi } from 'vitest';
import {
  getShellData,
  readShellSocietyContact,
} from '../../src/core/tenancy/shell-data';
import type { RequestContext } from '../../src/core/tenancy/request-context';

vi.mock('server-only', () => ({}));
vi.mock('../../src/core/home/workspace-operations', () => ({
  getResidentFlatOptions: vi.fn(),
}));

function contextFor(result: {
  data: {
    name: string;
    address: string | null;
    city: string | null;
    contact_email: string | null;
    contact_phone: string | null;
  } | null;
  error: { code: string } | null;
}) {
  const maybeSingle = vi.fn().mockResolvedValue(result);
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const warn = vi.fn();
  return {
    context: {
      societyId: 'society-1',
      db: { from },
      logger: { warn },
    } as unknown as Pick<RequestContext, 'db' | 'logger' | 'societyId'>,
    warn,
  };
}

describe('readShellSocietyContact', () => {
  it('keeps only the society fields saved for the footer', async () => {
    const { context, warn } = contextFor({
      data: {
        name: 'Synthetic Society',
        address: null,
        city: 'Pune',
        contact_email: 'office@example.test',
        contact_phone: null,
      },
      error: null,
    });

    await expect(readShellSocietyContact(context)).resolves.toEqual({
      name: 'Synthetic Society',
      address: null,
      city: 'Pune',
      contactEmail: 'office@example.test',
      contactPhone: null,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('loads managing-body names through the member-safe RPC', async () => {
    const societyQuery = {
      eq: vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            name: 'Synthetic Society',
            address: null,
            city: 'Pune',
            contact_email: null,
            contact_phone: null,
          },
          error: null,
        }),
      }),
      in: vi.fn().mockResolvedValue({
        data: [{ id: 'society-1', name: 'Synthetic Society' }],
        error: null,
      }),
    };
    const from = vi.fn((table: string) => {
      if (table === 'society_reference_profiles') {
        throw new Error('Direct managing-body reads must not be used.');
      }
      return { select: vi.fn(() => societyQuery) };
    });
    const rpc = vi.fn().mockResolvedValue({
      data: 'Green Meadows Association',
      error: null,
    });
    const context = {
      societyId: 'society-1',
      memberships: [{ societyId: 'society-1', roles: ['admin'] }],
      db: { from, rpc },
      logger: { warn: vi.fn() },
    } as unknown as RequestContext;

    await expect(getShellData(context)).resolves.toMatchObject({
      places: [
        {
          href: '/admin',
          label: 'Green Meadows Association',
          societyId: 'society-1',
        },
      ],
    });
    expect(rpc).toHaveBeenCalledWith('society_managing_body_name_get', {
      p_society_id: 'society-1',
    });
    expect(from).not.toHaveBeenCalledWith('society_reference_profiles');
  });

  it('logs and omits the contact block when the read fails', async () => {
    const { context, warn } = contextFor({
      data: null,
      error: { code: 'PGRST500' },
    });

    await expect(readShellSocietyContact(context)).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith('shell.society_contact_unavailable', {
      societyId: 'society-1',
      databaseCode: 'PGRST500',
    });
  });
});
