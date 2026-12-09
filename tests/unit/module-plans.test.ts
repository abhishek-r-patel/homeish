// Verify subscription plans build on each other and treat unknown plan text as not set.
import { describe, expect, it } from 'vitest';
import { MODULE_KEYS } from '../../src/core/modules';
import {
  getPlanAddedModules,
  isModuleInPlan,
  parsePlanKey,
  PLAN_KEYS,
} from '../../src/core/modules/plans';

describe('subscription plans', () => {
  it('includes more modules in each higher plan and every module in Ultra', () => {
    const counts = PLAN_KEYS.map(
      (planKey) =>
        MODULE_KEYS.filter(
          (moduleKey) =>
            moduleKey !== 'core' && isModuleInPlan(moduleKey, planKey),
        ).length,
    );
    // Each count includes Hindi (`language`), which every plan carries.
    expect(counts).toEqual([7, 12, 16, 21, 26]);
    expect(getPlanAddedModules('standard')).toContain('billing');
  });

  it('treats a module from a higher plan as an add-on', () => {
    expect(isModuleInPlan('billing', 'basic')).toBe(false);
    expect(isModuleInPlan('billing', 'pro')).toBe(true);
    expect(isModuleInPlan('core', 'basic')).toBe(true);
  });

  it('reads only exact plan keys and treats old free text as not set', () => {
    expect(parsePlanKey('plus')).toBe('plus');
    expect(parsePlanKey('Plus')).toBeNull();
    expect(parsePlanKey('Pilot – free')).toBeNull();
    expect(parsePlanKey(null)).toBeNull();
  });
});
