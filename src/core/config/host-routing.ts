// Resolve explicit public hosts without treating a hostname as authorization.
import type { parseRoutingEnvironment } from './env-schema';
import {
  findReservedSociety,
  reservedSocieties,
  type ReservedSociety,
} from './societies';

export type RoutingConfiguration = ReturnType<typeof parseRoutingEnvironment>;
export type SiteSurface = 'website' | 'demo' | 'beta' | 'society';

export function homeishHosts(configuration: RoutingConfiguration) {
  const base = configuration.APP_BASE_DOMAIN;
  return {
    beta: `beta-${base}`,
    betaDemo: `demo-beta-${base}`,
    demo: `demo-${base}`,
    website: base,
  } as const;
}

export function parseRequestHost(host: string | null) {
  const match = host?.match(
    /^([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?|\[::1\])(?::([0-9]{1,5}))?$/i,
  );
  if (!match || (match[2] && (+match[2] < 1 || +match[2] > 65535))) {
    return null;
  }
  return { hostname: match[1].toLowerCase(), port: match[2] };
}

// Societies live only on the shared deployment, at flat slug-based addresses.
export function resolveSociety(
  host: string | null,
  configuration: RoutingConfiguration,
  societies: readonly ReservedSociety[] = reservedSocieties,
): ReservedSociety | null {
  const parsed = parseRequestHost(host);
  if (!parsed || configuration.APP_DEPLOYMENT !== 'shared') return null;
  const { hostname, port } = parsed;
  let suffix: string | null = null;
  if (configuration.allowLocalHosts && hostname.endsWith('.localhost')) {
    suffix = '.localhost';
  } else if (!port || port === '443') {
    suffix = `-${configuration.APP_BASE_DOMAIN}`;
  }
  if (!suffix || !hostname.endsWith(suffix)) return null;
  const slug = hostname.slice(0, -suffix.length);
  return slug.includes('.') ? null : findReservedSociety(slug, societies);
}

// Disabled hosts serve only the placeholder; active hosts serve the app but never the developer console.
export function societyServesPath(society: ReservedSociety, pathname: string) {
  if (society.status !== 'active') return pathname === '/';
  return pathname !== '/developer' && !pathname.startsWith('/developer/');
}

export function resolveSiteSurface(
  host: string | null,
  configuration: RoutingConfiguration,
  societies: readonly ReservedSociety[] = reservedSocieties,
): SiteSurface | null {
  const parsed = parseRequestHost(host);
  if (!parsed) return null;
  if (resolveSociety(host, configuration, societies)) return 'society';
  const { hostname, port } = parsed;
  const deployment = configuration.APP_DEPLOYMENT;
  const hosts = homeishHosts(configuration);

  if (configuration.allowLocalHosts) {
    if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
      if (deployment === 'demo') return 'demo';
      return deployment === 'beta' ? 'beta' : 'website';
    }
    if (hostname === 'demo.localhost') return 'demo';
    if (hostname === 'beta.localhost') {
      return deployment === 'beta' ? 'beta' : null;
    }
  }

  if (port && port !== '443') return null;
  if (deployment === 'shared' && hostname === hosts.website) return 'website';
  if (deployment === 'demo' && hostname === hosts.demo) return 'demo';
  if (deployment === 'beta' && hostname === hosts.beta) return 'beta';
  if (deployment === 'beta' && hostname === hosts.betaDemo) return 'demo';

  if (
    hostname === configuration.VERCEL_URL ||
    hostname === configuration.VERCEL_PROJECT_PRODUCTION_URL
  ) {
    if (deployment === 'demo') return 'demo';
    return deployment === 'beta' ? 'beta' : 'website';
  }
  return null;
}

export function siteOrigin(
  surface: Exclude<SiteSurface, 'society'>,
  host: string,
  configuration: RoutingConfiguration,
): string {
  const parsed = parseRequestHost(host);
  const isLocal =
    configuration.allowLocalHosts &&
    parsed &&
    (['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) ||
      parsed.hostname.endsWith('.localhost'));
  if (isLocal) {
    const prefix = surface === 'website' ? '' : `${surface}.`;
    return `http://${prefix}localhost${parsed.port ? `:${parsed.port}` : ''}`;
  }
  const hosts = homeishHosts(configuration);
  if (surface === 'website') return `https://${hosts.website}`;
  if (surface === 'beta') return `https://${hosts.beta}`;
  return `https://${
    configuration.APP_DEPLOYMENT === 'beta' ? hosts.betaDemo : hosts.demo
  }`;
}
