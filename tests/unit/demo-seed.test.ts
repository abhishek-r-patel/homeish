// Verify P61 seed target isolation, dry-run defaults and safe command planning.
import { describe, expect, it } from 'vitest';
import {
  assertSeedApplyAllowed,
  buildSeedPlan,
  describeSeedTarget,
  parseSeedArgs,
} from '../../scripts/demo-seed.mjs';

describe('P61 demo seed command', () => {
  it('defaults to a dry run on the India date', () => {
    const parsed = parseSeedArgs([], new Date('2026-12-03T20:00:00Z'));
    expect(parsed.errors).toEqual([]);
    expect(parsed.input).toMatchObject({
      apply: false,
      resetDay: '2026-12-04',
    });
  });

  it('allows local and testdb, but never live', () => {
    expect(describeSeedTarget('http://127.0.0.1:54321')).toMatchObject({
      kind: 'local',
    });
    expect(
      describeSeedTarget('https://oqyagsabodaueghtrocv.supabase.co'),
    ).toMatchObject({ kind: 'testdb', label: 'homeish-testdb' });
    expect(() =>
      describeSeedTarget('https://yhwadldjeyirkgbmoctb.supabase.co'),
    ).toThrow('Live is never');
    expect(() =>
      describeSeedTarget('https://unknown-project.supabase.co'),
    ).toThrow('Unknown Supabase target');
    expect(() =>
      describeSeedTarget(
        'https://oqyagsabodaueghtrocv.supabase.co.attacker.invalid',
      ),
    ).toThrow('Unknown Supabase target');
    expect(() =>
      describeSeedTarget('https://oqyagsabodaueghtrocv.supabase.co:444'),
    ).toThrow('exact HTTPS origin');
    expect(() =>
      describeSeedTarget('https://oqyagsabodaueghtrocv.supabase.co/redirect'),
    ).toThrow('exact HTTPS origin');
  });

  it('requires a separate confirmation for hosted demo', () => {
    const target = describeSeedTarget(
      'https://iauusmylbymplqtheinp.supabase.co',
    );
    const input = {
      apply: true,
      confirmDemo: false,
      requestTrace: 'demo-test',
      resetDay: '2026-12-03',
    };
    expect(() => assertSeedApplyAllowed(target, input)).toThrow(
      '--confirm-demo',
    );
    expect(() =>
      assertSeedApplyAllowed(target, { ...input, confirmDemo: true }),
    ).not.toThrow();
  });

  it('prints only the named target and reference data', () => {
    const plan = buildSeedPlan(
      describeSeedTarget('https://oqyagsabodaueghtrocv.supabase.co'),
      {
        apply: false,
        confirmDemo: false,
        requestTrace: 'trace-123',
        resetDay: '2026-12-03',
      },
    );
    expect(plan).toContain('homeish-testdb');
    expect(plan).toContain('dry run, nothing is written');
    expect(plan).toContain('Green Meadows Residency (90 flats)');
    expect(plan).toContain('Gulmohar Apartments (30 flats)');
    expect(plan).not.toContain('supabase.co');
  });
});
