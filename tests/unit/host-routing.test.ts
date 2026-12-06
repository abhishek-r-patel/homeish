// Host allow-list, environment isolation and safe cross-host links.
import { describe, expect, it } from 'vitest';
import { parseRoutingEnvironment } from '../../src/core/config/env-schema';
import {
  resolveSiteSurface,
  resolveSociety,
  siteOrigin,
  societyServesPath,
} from '../../src/core/config/host-routing';

const shared = parseRoutingEnvironment({ VERCEL: '1' });
const beta = parseRoutingEnvironment({ VERCEL: '1', APP_DEPLOYMENT: 'beta' });
const demo = parseRoutingEnvironment({ VERCEL: '1', APP_DEPLOYMENT: 'demo' });
const localBetaFor = () => parseRoutingEnvironment({ APP_DEPLOYMENT: 'beta' });

describe('host routing', () => {
  it.each([
    ['homeish.vercel.app', 'website'],
    ['HOMEISH.VERCEL.APP:443', 'website'],
  ])('routes shared host %s to %s', (host, surface) => {
    expect(resolveSiteSurface(host, shared)).toBe(surface);
    expect(resolveSiteSurface(host, beta)).toBeNull();
    expect(resolveSiteSurface(host, demo)).toBeNull();
  });

  it('serves each project only on its own flat addresses', () => {
    expect(resolveSiteSurface('demo-homeish.vercel.app', demo)).toBe('demo');
    expect(resolveSiteSurface('demo-homeish.vercel.app', shared)).toBeNull();
    expect(resolveSiteSurface('beta-homeish.vercel.app', beta)).toBe('beta');
    expect(resolveSiteSurface('demo-beta-homeish.vercel.app', beta)).toBe(
      'demo',
    );
    expect(resolveSiteSurface('beta-homeish.vercel.app', shared)).toBeNull();
    expect(resolveSiteSurface('demo-beta-homeish.vercel.app', demo)).toBeNull();
    expect(resolveSiteSurface('demo.homeish.vercel.app', demo)).toBeNull();
    expect(resolveSiteSurface('beta.homeish.vercel.app', beta)).toBeNull();
  });

  it.each([
    null,
    '',
    'unknown.homeish.vercel.app',
    'demo.homeish.vercel.app.attacker.test',
    'beta.homeish.vercel.app',
    'demo.homeish.vercel.app',
    'attacker.test',
    'https://homeish.vercel.app',
    'homeish.vercel.app,attacker.test',
    'homeish.vercel.app@attacker.test',
    'homeish.vercel.app/path',
    'homeish.vercel.app:0',
    'homeish.vercel.app:65536',
    'homeish.vercel.app:3000',
    'localhost:3000',
    'demo.localhost:3000',
  ])('rejects unknown or malformed host %s on Vercel', (host) => {
    expect(resolveSiteSurface(host, shared)).toBeNull();
    expect(resolveSiteSurface(host, beta)).toBeNull();
    expect(resolveSiteSurface(host, demo)).toBeNull();
  });

  it('serves reserved Maplewood only as a disabled shared-app society', () => {
    expect(resolveSiteSurface('maplewood-homeish.vercel.app', shared)).toBe(
      'society',
    );
    expect(resolveSociety('maplewood-homeish.vercel.app', shared)).toEqual({
      slug: 'maplewood',
      name: 'Maplewood',
      status: 'disabled',
    });
    expect(resolveSiteSurface('maplewood-homeish.vercel.app', beta)).toBeNull();
    expect(
      resolveSiteSurface('maplewood.homeish.vercel.app', shared),
    ).toBeNull();
    for (const host of [
      'maplewood-homeish.vercel.app:3000',
      'maplewood.localhost:3000',
      'x.maplewood-homeish.vercel.app',
      'maplewood-homeish.vercel.app.attacker.test',
    ]) {
      expect(resolveSiteSurface(host, shared)).toBeNull();
    }
  });

  it('serves active societies with the app but never on beta or the developer console', () => {
    const societies = [
      { slug: 'maplewood', name: 'Maplewood', status: 'disabled' },
      { slug: 'oak-grove', name: 'Oak Grove', status: 'active' },
    ] as const;
    const active = resolveSociety(
      'oak-grove-homeish.vercel.app',
      shared,
      societies,
    );
    expect(active).toEqual(societies[1]);
    expect(
      resolveSiteSurface('oak-grove-homeish.vercel.app', shared, societies),
    ).toBe('society');
    expect(
      resolveSiteSurface('oak-grove-homeish.vercel.app', beta, societies),
    ).toBeNull();
    expect(
      resolveSiteSurface('oak-grove.localhost:3000', localBetaFor(), societies),
    ).toBeNull();
    expect(
      resolveSiteSurface('oak-grove-homeish.vercel.app', shared),
    ).toBeNull();
    for (const host of [
      'x.oak-grove-homeish.vercel.app',
      'oak-grove-homeish.vercel.app:3000',
      'oak-grove-homeish.vercel.app.attacker.test',
    ]) {
      expect(resolveSiteSurface(host, shared, societies)).toBeNull();
    }
    for (const path of ['/', '/login', '/session', '/admin/billing']) {
      expect(societyServesPath(active!, path)).toBe(true);
    }
    for (const path of ['/developer', '/developer/login']) {
      expect(societyServesPath(active!, path)).toBe(false);
    }
    expect(societyServesPath(societies[0], '/')).toBe(true);
    expect(societyServesPath(societies[0], '/login')).toBe(false);
  });

  it('accepts only explicitly supplied deployment aliases', () => {
    const configuration = parseRoutingEnvironment({
      VERCEL: '1',
      APP_DEPLOYMENT: 'beta',
      VERCEL_URL: 'beta-homeish-abc-team.vercel.app',
      VERCEL_PROJECT_PRODUCTION_URL: 'beta-homeish.vercel.app',
    });
    expect(resolveSiteSurface(configuration.VERCEL_URL!, configuration)).toBe(
      'beta',
    );
    expect(resolveSiteSurface('beta-homeish.vercel.app', configuration)).toBe(
      'beta',
    );
    expect(resolveSiteSurface('other.vercel.app', configuration)).toBeNull();
    expect(
      resolveSiteSurface('demo.homeish.vercel.app', configuration),
    ).toBeNull();
    const demoConfiguration = parseRoutingEnvironment({
      VERCEL: '1',
      APP_DEPLOYMENT: 'demo',
      VERCEL_URL: 'demo-homeish-abc-team.vercel.app',
      VERCEL_PROJECT_PRODUCTION_URL: 'demo-homeish.vercel.app',
    });
    expect(
      resolveSiteSurface(demoConfiguration.VERCEL_URL!, demoConfiguration),
    ).toBe('demo');
  });

  it('supports local hosts without enabling beta on the shared app', () => {
    const local = parseRoutingEnvironment({});
    expect(resolveSiteSurface('127.0.0.1:3000', local)).toBe('website');
    expect(resolveSiteSurface('[::1]:3000', local)).toBe('website');
    expect(resolveSiteSurface('demo.localhost:3000', local)).toBe('demo');
    expect(resolveSiteSurface('maplewood.localhost:3000', local)).toBe(
      'society',
    );
    expect(
      resolveSiteSurface('maplewood.localhost:3000', localBetaFor()),
    ).toBeNull();
    expect(resolveSiteSurface('beta.localhost:3000', local)).toBeNull();
    expect(resolveSiteSurface('unknown.localhost:3000', local)).toBeNull();
    const localBeta = parseRoutingEnvironment({ APP_DEPLOYMENT: 'beta' });
    expect(resolveSiteSurface('localhost:3000', localBeta)).toBe('beta');
    expect(resolveSiteSurface('beta.localhost:3000', localBeta)).toBe('beta');
    expect(resolveSiteSurface('demo.localhost:3000', localBeta)).toBe('demo');
  });

  it('builds canonical public links and preserves local ports', () => {
    expect(siteOrigin('demo', 'homeish-abc-team.vercel.app', shared)).toBe(
      'https://demo-homeish.vercel.app',
    );
    expect(siteOrigin('beta', 'beta-homeish.vercel.app', beta)).toBe(
      'https://beta-homeish.vercel.app',
    );
    expect(siteOrigin('demo', 'beta-homeish.vercel.app', beta)).toBe(
      'https://demo-beta-homeish.vercel.app',
    );
    expect(siteOrigin('website', 'maplewood-homeish.vercel.app', shared)).toBe(
      'https://homeish.vercel.app',
    );
    expect(
      siteOrigin('demo', '127.0.0.1:3000', parseRoutingEnvironment({})),
    ).toBe('http://demo.localhost:3000');
  });

  it('validates deployment configuration without exposing values', () => {
    expect(() => parseRoutingEnvironment({ APP_DEPLOYMENT: 'wrong' })).toThrow(
      'APP_DEPLOYMENT',
    );
    expect(() =>
      parseRoutingEnvironment({ APP_BASE_DOMAIN: 'https://bad.test' }),
    ).toThrow('APP_BASE_DOMAIN');
  });
});
