// Read-only checks for the four Homeish environments.
import type { RoutingConfiguration } from '@/core/config/host-routing';
import { homeishHosts } from '@/core/config/host-routing';

export type EnvironmentKey = 'live' | 'public-demo' | 'beta' | 'beta-demo';
export type EnvironmentHealth = 'up' | 'down' | 'checking';

export type EnvironmentStatus = {
  address: string;
  branch: 'main' | 'beta';
  database: 'homeish-live' | 'homeish-demo' | 'homeish-testdb';
  health: EnvironmentHealth;
  isCurrent: boolean;
  key: EnvironmentKey;
  name: string;
};

type Fetcher = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

function currentEnvironment(
  host: string,
  configuration: RoutingConfiguration,
): EnvironmentKey {
  if (configuration.APP_DEPLOYMENT === 'demo') return 'public-demo';
  if (configuration.APP_DEPLOYMENT === 'beta') {
    const normalizedHost = host.split(':', 1)[0]?.toLowerCase() ?? '';
    return normalizedHost === homeishHosts(configuration).betaDemo
      ? 'beta-demo'
      : 'beta';
  }
  return 'live';
}

async function checkEnvironment(address: string, fetcher: Fetcher) {
  try {
    const response = await fetcher(`https://${address}/api/health`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) return 'down' as const;
    const body: unknown = await response.json();
    return typeof body === 'object' &&
      body !== null &&
      'status' in body &&
      body.status === 'ok'
      ? ('up' as const)
      : ('down' as const);
  } catch {
    return 'down' as const;
  }
}

export async function getDeveloperEnvironmentStatus(
  host: string,
  configuration: RoutingConfiguration,
  fetcher: Fetcher = fetch,
): Promise<EnvironmentStatus[]> {
  const hosts = homeishHosts(configuration);
  const current = currentEnvironment(host, configuration);
  const rows = [
    {
      key: 'live',
      name: 'Live',
      address: hosts.website,
      branch: 'main',
      database: 'homeish-live',
    },
    {
      key: 'public-demo',
      name: 'Public demo',
      address: hosts.demo,
      branch: 'main',
      database: 'homeish-demo',
    },
    {
      key: 'beta',
      name: 'Beta',
      address: hosts.beta,
      branch: 'beta',
      database: 'homeish-testdb',
    },
    {
      key: 'beta-demo',
      name: 'Beta demo',
      address: hosts.betaDemo,
      branch: 'beta',
      database: 'homeish-testdb',
    },
  ] as const;

  if (configuration.allowLocalHosts) {
    return rows.map((row) => ({
      ...row,
      health: 'checking',
      isCurrent: row.key === current,
    }));
  }

  const health = await Promise.all(
    rows.map((row) => checkEnvironment(row.address, fetcher)),
  );
  return rows.map((row, index) => ({
    ...row,
    health: health[index] ?? 'down',
    isCurrent: row.key === current,
  }));
}
