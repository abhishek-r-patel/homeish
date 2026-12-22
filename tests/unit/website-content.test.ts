// Keep public explanations and plan claims aligned with the app's selectable features.
import { describe, expect, it } from 'vitest';
import { MODULE_KEYS, MODULE_REGISTRY } from '../../src/core/modules';
import {
  isModuleInPlan,
  PLAN_KEYS,
  PLAN_NAMES,
} from '../../src/core/modules/plans';
import { websiteContent } from '../../src/core/website/content';

describe('public feature catalogue', () => {
  const features = websiteContent.moduleGroups.flatMap(
    (group) => group.modules,
  );
  const selectable = MODULE_KEYS.filter((key) => key !== 'core');

  it('explains each selectable feature once, without empty topics', () => {
    expect(features.map(({ key }) => key).sort()).toEqual(
      selectable.toSorted(),
    );
    expect(websiteContent.facts).toContain(`${features.length} feature areas`);
    for (const group of websiteContent.moduleGroups) {
      expect(group.modules.length).toBeGreaterThan(0);
      for (const feature of group.modules) {
        expect(feature.name).toBe(MODULE_REGISTRY[feature.key].name);
        expect(feature.benefit).toMatch(/\S/);
        expect(feature.detail).toMatch(/\S/);
        if (feature.key === 'sos') expect(group.name).toBe('Gate & Security');
      }
    }
  });

  it('shows the first included plan and compares every feature except shared Hindi', () => {
    expect(websiteContent.plans.map(({ key }) => key)).toEqual(PLAN_KEYS);
    const rows = websiteContent.planComparison;
    expect(rows.map(({ key }) => key).sort()).toEqual(
      selectable.filter((key) => key !== 'language').sort(),
    );
    for (const feature of features) {
      const included = PLAN_KEYS.filter((plan) =>
        isModuleInPlan(feature.key, plan),
      );
      expect(feature.includedFrom).toBe(PLAN_NAMES[included[0]]);
      if (feature.key === 'language') {
        expect(included).toEqual(PLAN_KEYS);
        expect(websiteContent.plansDescription).toContain(
          'Hindi comes with every plan',
        );
      } else {
        expect(rows.find(({ key }) => key === feature.key)?.inPlans).toEqual(
          PLAN_KEYS.map((plan) => included.includes(plan)),
        );
      }
    }
  });
});
