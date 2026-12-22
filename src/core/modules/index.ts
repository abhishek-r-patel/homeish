// Single source of truth for module metadata, settings hooks, navigation and permissions.
import type { PermissionMaps, SocietyRole } from '../permissions';
import { MODULE_KEYS, type ModuleKey } from './module-types';
import {
  ADMIN_NAVIGATION_TOPICS,
  RESIDENT_NAVIGATION_TOPICS,
  type ModuleDefinition,
  type ModuleNavigationItem,
  type NavigationTopic,
} from './registry-shared';

export { MODULE_KEYS };
export type { ModuleKey };

import { EngagementModules } from './registry-engagement';
import { GovernanceModules } from './registry-governance';
import { OperationsModules } from './registry-operations';
import { PlatformModules } from './registry-platform';
import { ResidentModules } from './registry-resident';

export const MODULE_REGISTRY: Readonly<Record<ModuleKey, ModuleDefinition>> = {
  ...PlatformModules,
  ...ResidentModules,
  ...OperationsModules,
  ...GovernanceModules,
  ...EngagementModules,
} as Readonly<Record<ModuleKey, ModuleDefinition>>;

export function getModuleDefinition(moduleKey: ModuleKey) {
  return MODULE_REGISTRY[moduleKey];
}

export function getModuleNavigation(moduleKey: ModuleKey, role: SocietyRole) {
  return MODULE_REGISTRY[moduleKey].navigation[role] ?? [];
}

export function parseModuleSettings(moduleKey: ModuleKey, settings: unknown) {
  return MODULE_REGISTRY[moduleKey].settingsSchema.parse(settings);
}

const ROLE_MODULE_ORDER: Readonly<Record<SocietyRole, readonly ModuleKey[]>> = {
  admin: [
    'core',
    'language',
    'visitor',
    'billing',
    'service_request',
    'delivery',
    'staff',
    'housekeeping',
    'amc',
    'notice',
    'amenity',
    'directory',
    'expense',
    'tenancy',
    'sos',
    'document',
    'parking',
    'vendor',
    'patrol',
    'metering',
    'asset',
    'home_services',
    'poll',
    'meeting',
    'event',
    'community',
    'major_works',
  ],
  committee: [
    'core',
    'language',
    'billing',
    'expense',
    'service_request',
    'delivery',
    'notice',
    'housekeeping',
    'staff',
    'amc',
    'amenity',
    'directory',
    'tenancy',
    'sos',
    'document',
    'parking',
    'vendor',
    'patrol',
    'metering',
    'asset',
    'home_services',
    'poll',
    'meeting',
    'event',
    'major_works',
  ],
  guard: [
    'core',
    'visitor',
    'delivery',
    'staff',
    'directory',
    'tenancy',
    'sos',
    'parking',
    'patrol',
    'metering',
    'service_request',
  ],
  hk_supervisor: ['core', 'housekeeping', 'service_request', 'staff'],
  resident: [
    'core',
    'visitor',
    'billing',
    'service_request',
    'delivery',
    'staff',
    'notice',
    'amenity',
    'directory',
    'tenancy',
    'sos',
    'document',
    'parking',
    'metering',
    'home_services',
    'poll',
    'meeting',
    'event',
    'community',
    'major_works',
  ],
};

export type RoleNavigationItem = ModuleNavigationItem & {
  moduleKey: ModuleKey;
  topic: NavigationTopic;
};

const ADMIN_TOPIC_BY_HREF: Readonly<Record<string, NavigationTopic>> = {
  '/admin': 'Today',
  '/admin/analytics': 'Today',
  '/admin/calendar': 'Today',
  '/admin/features': 'Settings & Help',
  '/admin/communication': 'Today',
  '/admin/action-plans': 'Today',
  '/admin/visitors': 'Gate & Security',
  '/admin/deliveries': 'Gate & Security',
  '/admin/guards': 'Gate & Security',
  '/admin/staff': 'Gate & Security',
  '/admin/patrol': 'Gate & Security',
  '/admin/parking': 'Gate & Security',
  '/admin/sos': 'Gate & Security',
  '/admin/billing': 'Money',
  '/admin/expenses': 'Money',
  '/admin/vendors': 'Money',
  '/admin/metering': 'Money',
  '/admin/members': 'Residents & Homes',
  '/admin/settings': 'Residents & Homes',
  '/admin/structure': 'Residents & Homes',
  '/admin/directory': 'Residents & Homes',
  '/admin/tenancy': 'Residents & Homes',
  '/admin/documents': 'Residents & Homes',
  '/admin/requests': 'Upkeep',
  '/admin/housekeeping': 'Upkeep',
  '/admin/amc': 'Upkeep',
  '/admin/assets': 'Upkeep',
  '/admin/home-services': 'Upkeep',
  '/admin/major-works': 'Upkeep',
  '/admin/notices': 'Community & Meetings',
  '/admin/events': 'Community & Meetings',
  '/admin/amenities': 'Community & Meetings',
  '/admin/polls': 'Community & Meetings',
  '/admin/meetings': 'Community & Meetings',
  '/admin/community': 'Community & Meetings',
  '/admin/letters': 'Community & Meetings',
  '/admin/contact-log': 'Community & Meetings',
  '/admin/compliance': 'Community & Meetings',
  '/admin/society-profile': 'Settings & Help',
  '/admin/adoption': 'Settings & Help',
  '/admin/jobs': 'Settings & Help',
  '/help': 'Settings & Help',
};

const RESIDENT_TOPIC_BY_HREF: Readonly<Record<string, NavigationTopic>> = {
  '/household': 'My Home',
  '/action-plans': 'My Home',
  '/deliveries': 'My Home',
  '/staff': 'My Home',
  '/parking': 'My Home',
  '/metering': 'My Home',
  '/documents': 'My Home',
  '/tenancy': 'My Home',
  '/home-services': 'Get Help',
  '/calendar': 'My Home',
  '/sos': 'Get Help',
  '/help': 'Get Help',
  '/notices': 'Society',
  '/events': 'Society',
  '/amenities': 'Society',
  '/community': 'Society',
  '/directory': 'Society',
  '/budget': 'Society',
  '/major-works': 'Society',
  '/polls': 'Have Your Say',
  '/elections': 'Have Your Say',
  '/meetings': 'Have Your Say',
};

const FIXED_TAB_HREFS: Readonly<Record<SocietyRole, readonly string[]>> = {
  resident: ['/home', '/visitors', '/bills', '/requests'],
  admin: ['/admin', '/admin/visitors', '/admin/billing', '/admin/requests'],
  committee: ['/admin', '/admin/billing', '/admin/requests'],
  guard: [],
  hk_supervisor: [],
};

function topicFor(
  role: SocietyRole,
  item: ModuleNavigationItem,
): NavigationTopic {
  if (role === 'admin' || role === 'committee') {
    return (
      ADMIN_TOPIC_BY_HREF[item.href.split('?')[0] ?? item.href] ??
      (item.section === 'Overview' ? 'Today' : 'Settings & Help')
    );
  }
  if (role === 'resident') {
    return (
      RESIDENT_TOPIC_BY_HREF[item.href.split('?')[0] ?? item.href] ?? 'Society'
    );
  }
  return 'Society';
}

export function getRoleNavigation(
  roles: readonly SocietyRole[],
  enabledModules: readonly ModuleKey[],
  permissionMaps?: PermissionMaps,
): RoleNavigationItem[] {
  const enabled = new Set<ModuleKey>(['core', ...enabledModules]);
  const destinations = new Map<
    string,
    ModuleNavigationItem & { moduleKey: ModuleKey; order: number }
  >();

  for (const role of roles) {
    for (const [order, moduleKey] of ROLE_MODULE_ORDER[role].entries()) {
      if (!enabled.has(moduleKey)) continue;
      const definition = MODULE_REGISTRY[moduleKey];
      const rolePermissions = definition.permissions;
      const modulePermissions = permissionMaps?.[moduleKey] ?? rolePermissions;

      for (const item of definition.navigation[role] ?? []) {
        if (!modulePermissions[item.permission]?.includes(role)) continue;
        const existing = destinations.get(item.href);
        const candidate = { ...item, moduleKey, order };
        if (!existing || order < existing.order) {
          destinations.set(item.href, candidate);
        }
      }
    }
  }

  return [...destinations.values()]
    .sort((left, right) => left.order - right.order)
    .map((item) => ({
      href: item.href,
      label: item.label,
      moduleKey: item.moduleKey,
      topic: topicFor(roles[0] ?? 'admin', item),
      permission: item.permission,
      section: item.section,
    }));
}

export function getRoleNavigationGroups(
  roles: readonly SocietyRole[],
  enabledModules: readonly ModuleKey[],
  permissionMaps?: PermissionMaps,
) {
  const items = getRoleNavigation(roles, enabledModules, permissionMaps);
  const role = roles[0];
  const topicOrder =
    role === 'resident' ? RESIDENT_NAVIGATION_TOPICS : ADMIN_NAVIGATION_TOPICS;
  return topicOrder.flatMap((topic) => {
    const groupItems = items.filter((item) => item.topic === topic);
    return groupItems.length ? [{ topic, items: groupItems }] : [];
  });
}

export function getRoleTabs(
  role: SocietyRole,
  enabledModules: readonly ModuleKey[],
  permissionMaps?: PermissionMaps,
) {
  const items = getRoleNavigation([role], enabledModules, permissionMaps);
  const selected: RoleNavigationItem[] = [];
  for (const href of FIXED_TAB_HREFS[role]) {
    const item = items.find((candidate) => candidate.href === href);
    if (item) selected.push(item);
  }
  if (
    role === 'resident' &&
    !selected.some((item) => item.href === '/visitors')
  ) {
    const deliveries = items.find((item) => item.href === '/deliveries');
    if (deliveries) selected.splice(1, 0, deliveries);
  }
  return selected;
}
