// Subscription plans (PRD D-105): which plan first includes each switchable module.
import type { ModuleKey } from './module-types';

export const PLAN_KEYS = ['basic', 'standard', 'plus', 'pro', 'ultra'] as const;

export type PlanKey = (typeof PLAN_KEYS)[number];

export const PLAN_NAMES: Readonly<Record<PlanKey, string>> = {
  basic: 'Basic',
  standard: 'Standard',
  plus: 'Plus',
  pro: 'Pro',
  ultra: 'Ultra',
};

export const PLAN_FOCUS: Readonly<Record<PlanKey, string>> = {
  basic: 'Gate and voice',
  standard: 'Collect and share',
  plus: 'Books and contracts',
  pro: 'Committee and community',
  ultra: 'Large campus',
};

export const PLAN_AUDIENCE: Readonly<Record<PlanKey, string>> = {
  basic: 'Any society starting out, with or without guards',
  standard: 'Societies that collect maintenance and share amenities',
  plus: 'Mid-size societies with a treasurer or manager',
  pro: 'Active committees with regular meetings, votes and lots of residents',
  ultra:
    'Large campuses with heavy operations, or societies going into redevelopment',
};

export const PLAN_STORY: Readonly<Record<PlanKey, string>> = {
  basic:
    'Get the society onto one app: the gate, notices and complaints in one place.',
  standard: 'Money comes in and shared spaces are organised.',
  plus: 'The treasurer and manager run the finances properly.',
  pro: 'The committee runs governance in the app.',
  ultra:
    'Big societies keep operations under control. Redevelopment is tracked from start to finish.',
};

// `language` sits in Basic so Hindi comes with every plan; `core` is always on and has no plan.
export const MODULE_PLAN: Readonly<
  Record<Exclude<ModuleKey, 'core'>, PlanKey>
> = {
  language: 'basic',
  visitor: 'basic',
  delivery: 'basic',
  notice: 'basic',
  service_request: 'basic',
  sos: 'basic',
  directory: 'basic',
  billing: 'standard',
  staff: 'standard',
  amenity: 'standard',
  parking: 'standard',
  event: 'standard',
  expense: 'plus',
  vendor: 'plus',
  amc: 'plus',
  tenancy: 'plus',
  meeting: 'pro',
  poll: 'pro',
  document: 'pro',
  community: 'pro',
  home_services: 'pro',
  major_works: 'ultra',
  metering: 'ultra',
  patrol: 'ultra',
  asset: 'ultra',
  housekeeping: 'ultra',
};

export function parsePlanKey(value: string | null | undefined): PlanKey | null {
  return PLAN_KEYS.find((planKey) => planKey === value) ?? null;
}

export function isModuleInPlan(moduleKey: ModuleKey, planKey: PlanKey) {
  if (moduleKey === 'core') return true;
  return (
    PLAN_KEYS.indexOf(MODULE_PLAN[moduleKey]) <= PLAN_KEYS.indexOf(planKey)
  );
}

export function getPlanAddedModules(planKey: PlanKey): readonly ModuleKey[] {
  return (Object.keys(MODULE_PLAN) as Exclude<ModuleKey, 'core'>[]).filter(
    (moduleKey) => MODULE_PLAN[moduleKey] === planKey,
  );
}
