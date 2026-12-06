// Verify nullable problem-label writes remain compatible before migration.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
}));

vi.mock('../../src/core/privileged/server-client', () => ({
  privilegedClient: {
    from: vi.fn(() => ({ insert: mocks.insert })),
  },
}));

import { writeErrorLog } from '../../src/core/privileged/log-writers';

describe('writeErrorLog', () => {
  beforeEach(() => mocks.insert.mockReset());

  it('writes the named problem label with scrubbed log context', async () => {
    mocks.insert.mockResolvedValue({ error: null });
    await writeErrorLog({
      reference_id: 'ERR-0123456789',
      source: 'server',
      severity: 'error',
      message: 'Failed.',
      problem_label: 'VISITOR_PASS_SHARE_AUDIT_FAILED',
    });

    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        problem_label: 'VISITOR_PASS_SHARE_AUDIT_FAILED',
      }),
    );
  });

  it('retries without the column when the migration is not applied yet', async () => {
    mocks.insert
      .mockResolvedValueOnce({
        error: { code: 'PGRST204', message: 'problem_label column missing' },
      })
      .mockResolvedValueOnce({ error: null });

    await writeErrorLog({
      reference_id: 'ERR-0123456789',
      source: 'server',
      severity: 'error',
      message: 'Failed.',
      problem_label: 'API_PRIVATE_FAILED',
    });

    expect(mocks.insert).toHaveBeenCalledTimes(2);
    expect(mocks.insert.mock.calls[1]?.[0]).not.toHaveProperty('problem_label');
  });
});
