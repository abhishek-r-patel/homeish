// Verify the developer environment card's fixed addresses and health states.
import { describe, expect, it, vi } from 'vitest';
import { parseRoutingEnvironment } from '../../src/core/config/env-schema';
import { getDeveloperEnvironmentStatus } from '../../src/core/developer/environment-status';

describe('developer environment status', () => {
  it('shows all fixed environments and the beta demo as current', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'ok' })))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'ok' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'bad' })));
    const rows = await getDeveloperEnvironmentStatus(
      'demo-beta-homeish.vercel.app',
      parseRoutingEnvironment({
        VERCEL: '1',
        APP_DEPLOYMENT: 'beta',
      }),
      fetcher,
    );

    expect(rows).toEqual([
      expect.objectContaining({
        key: 'live',
        address: 'homeish.vercel.app',
        branch: 'main',
        database: 'homeish-live',
        health: 'up',
        isCurrent: false,
      }),
      expect.objectContaining({
        key: 'public-demo',
        address: 'demo-homeish.vercel.app',
        database: 'homeish-demo',
        health: 'down',
      }),
      expect.objectContaining({
        key: 'beta',
        address: 'beta-homeish.vercel.app',
        database: 'homeish-testdb',
        health: 'up',
      }),
      expect.objectContaining({
        key: 'beta-demo',
        address: 'demo-beta-homeish.vercel.app',
        health: 'down',
        isCurrent: true,
      }),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it('does not probe hosted environments from local development', async () => {
    const fetcher = vi.fn();
    const rows = await getDeveloperEnvironmentStatus(
      'localhost:3000',
      parseRoutingEnvironment({}),
      fetcher,
    );
    expect(rows.every((row) => row.health === 'checking')).toBe(true);
    expect(rows.find((row) => row.key === 'live')?.isCurrent).toBe(true);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
