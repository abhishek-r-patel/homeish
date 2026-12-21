// Verify uncertain hosted resets preserve their lock and result history.
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  applyDemoWithDocument: vi.fn(),
  createDemoDocumentClient: vi.fn(),
  applyPreparedResetWithClient: vi.fn(),
  createHostedResetClient: vi.fn(),
  hasCommittedHostedReset: vi.fn(),
}));

vi.mock('../../src/core/privileged/demo-document.mjs', () => ({
  applyDemoWithDocument: mocks.applyDemoWithDocument,
  createDemoDocumentClient: mocks.createDemoDocumentClient,
  DemoDocumentError: class extends Error {},
}));

vi.mock('../../scripts/demo-reset-postgres.mjs', () => ({
  applyPreparedResetWithClient: mocks.applyPreparedResetWithClient,
  createHostedResetClient: mocks.createHostedResetClient,
  hasCommittedHostedReset: mocks.hasCommittedHostedReset,
  DemoResetOutcomeUnknownError: class extends Error {},
  DemoResetPostgresError: class extends Error {},
}));

import { applyDemoReset } from '../../scripts/demo-reset.mjs';
import { DemoResetOutcomeUnknownError } from '../../scripts/demo-reset-postgres.mjs';

const target = {
  kind: 'testdb',
  label: 'homeish-testdb',
  url: new URL('https://oqyagsabodaueghtrocv.supabase.co'),
};
const input = {
  apply: true,
  confirmDemo: false,
  requestTrace: 'uncertain-reset-test',
  resetDay: '2027-01-23',
};
const environment = {
  NODE_ENV: 'test' as const,
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role',
  SUPABASE_DB_URL:
    'postgresql://postgres.oqyagsabodaueghtrocv@aws-0-ap-south-1.pooler.supabase.com/postgres',
  SUPABASE_DB_CA_CERT: 'synthetic-public-ca',
};

function createApiClient(lockError: { message: string } | null = null) {
  const rpc = vi.fn(async (name: string) => {
    if (name === 'demo_reset_lock_acquire') return { error: lockError };
    if (name === 'demo_file_cleanup_pending') {
      return { data: [], error: null };
    }
    if (name === 'demo_reset_plan') {
      return { data: { societyCount: 2 }, error: null };
    }
    return { data: null, error: null };
  });
  const apiClient = {
    rpc,
    storage: {
      from: vi.fn(() => ({ remove: vi.fn(async () => ({ error: null })) })),
    },
  };
  return { apiClient, rpc };
}

afterEach(() => vi.resetAllMocks());

describe('hosted reset outcome handling', () => {
  it('keeps the lock and does not record failure when commit status is unknown', async () => {
    const { apiClient, rpc } = createApiClient();
    mocks.createDemoDocumentClient.mockReturnValue(apiClient);
    mocks.hasCommittedHostedReset.mockResolvedValue(false);
    mocks.applyDemoWithDocument.mockRejectedValue(
      new DemoResetOutcomeUnknownError('outcome unknown'),
    );

    await expect(
      applyDemoReset(target, input, environment),
    ).rejects.toBeInstanceOf(DemoResetOutcomeUnknownError);
    expect(rpc).not.toHaveBeenCalledWith(
      'demo_reset_record_result',
      expect.anything(),
    );
    expect(rpc).not.toHaveBeenCalledWith(
      'demo_reset_lock_release',
      expect.anything(),
    );
  });

  it('does not record a failed reset when another run owns the lock', async () => {
    const { apiClient, rpc } = createApiClient({
      message: 'another reset is running',
    });
    mocks.createDemoDocumentClient.mockReturnValue(apiClient);
    mocks.hasCommittedHostedReset.mockResolvedValue(false);

    await expect(applyDemoReset(target, input, environment)).rejects.toThrow(
      'Demo reset lock failed',
    );
    expect(rpc).not.toHaveBeenCalledWith(
      'demo_reset_record_result',
      expect.anything(),
    );
    expect(rpc).not.toHaveBeenCalledWith(
      'demo_reset_lock_release',
      expect.anything(),
    );
  });

  it('blocks reuse of a trace that already has a committed reset audit', async () => {
    const { apiClient, rpc } = createApiClient();
    mocks.createDemoDocumentClient.mockReturnValue(apiClient);
    mocks.hasCommittedHostedReset.mockResolvedValue(true);

    await expect(applyDemoReset(target, input, environment)).rejects.toThrow(
      'already has a committed homeish-testdb reset',
    );
    expect(rpc).not.toHaveBeenCalledWith(
      'demo_reset_lock_acquire',
      expect.anything(),
    );
  });
});
