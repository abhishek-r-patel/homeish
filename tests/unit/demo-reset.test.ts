// Verify P61 reset command planning keeps the same target boundary as seeding.
import { describe, expect, it } from 'vitest';
import { buildResetPlan } from '../../scripts/demo-reset.mjs';
import { describeSeedTarget } from '../../scripts/demo-seed.mjs';

describe('P61 demo reset command', () => {
  it('states the demo-only scope without exposing a project URL', () => {
    const plan = buildResetPlan(
      describeSeedTarget('https://oqyagsabodaueghtrocv.supabase.co'),
      {
        apply: false,
        confirmDemo: false,
        requestTrace: 'demo-reset-test',
        resetDay: '2026-12-03',
      },
    );
    expect(plan).toContain('dry run, nothing is written');
    expect(plan).toContain('homeish-testdb');
    expect(plan).toContain('reserved demo accounts only');
    expect(plan).not.toContain('supabase.co');
  });

  it('still refuses live through the shared target guard', () => {
    expect(() =>
      describeSeedTarget('https://yhwadldjeyirkgbmoctb.supabase.co'),
    ).toThrow('Live is never');
  });
});
