// Define one cohesive group of module metadata for the central registry.
// Single source of truth for module metadata, settings hooks, navigation and permissions.
import {
  amcSettingsSchema,
  DEFAULT_AMC_SETTINGS,
} from '../../modules/amc/schemas/validation';
import {
  amenitySettingsSchema,
  DEFAULT_AMENITY_SETTINGS,
} from '../../modules/amenity/schemas/validation';
import { type ModuleKey } from './module-types';
import type { ModuleDefinition } from './registry-shared';
import {
  emptySettings,
  emptySettingsAccess,
  emptySettingsSchema,
} from './registry-shared';

export const OperationsModules: Readonly<
  Partial<Record<ModuleKey, ModuleDefinition>>
> = {
  housekeeping: {
    core: false,
    defaultSettings: emptySettings,
    key: 'housekeeping',
    name: 'Housekeeping Inventory',
    navigation: {
      admin: [
        {
          href: '/admin/housekeeping',
          label: 'Housekeeping',
          permission: 'stock:list',
        },
      ],
      hk_supervisor: [
        {
          href: '/housekeeping',
          label: 'Housekeeping',
          permission: 'stock:list',
        },
      ],
      committee: [
        {
          href: '/admin/housekeeping',
          label: 'Housekeeping',
          permission: 'stock:list',
        },
      ],
    },
    permissions: {
      'stock:list': ['admin', 'hk_supervisor', 'committee'],
      'stock:manage': ['admin', 'hk_supervisor'],
    },
    settingsAccess: emptySettingsAccess,
    settingsSchema: emptySettingsSchema,
  },
  amc: {
    core: false,
    defaultSettings: DEFAULT_AMC_SETTINGS,
    key: 'amc',
    name: 'AMC Management',
    navigation: {
      admin: [{ href: '/admin/amc', label: 'AMC', permission: 'amc:list' }],
      committee: [{ href: '/admin/amc', label: 'AMC', permission: 'amc:list' }],
    },
    permissions: {
      'amc:list': ['admin', 'committee'],
      'amc:manage': ['admin'],
    },
    settingsAccess: {
      reminder_days: 'developer',
      due_soon_days: 'admin',
      urgent_days: 'admin',
    },
    settingsSchema: amcSettingsSchema,
  },
  notice: {
    core: false,
    defaultSettings: emptySettings,
    key: 'notice',
    name: 'Notice Board',
    navigation: {
      admin: [
        { href: '/admin/notices', label: 'Notices', permission: 'notice:list' },
      ],
      committee: [
        { href: '/admin/notices', label: 'Notices', permission: 'notice:list' },
      ],
      resident: [
        { href: '/notices', label: 'Notices', permission: 'notice:list' },
      ],
    },
    permissions: {
      'notice:list': ['admin', 'committee', 'resident'],
      'notice:create': ['admin', 'committee'],
      'notice:manage': ['admin', 'committee'],
      'notice:plan': ['admin'],
      'notice:propose_plan': ['committee'],
      'notice:archive': ['admin', 'committee'],
      'notice:acknowledge': ['resident'],
      'notice:suggest': ['resident'],
      'notice:suggestion:review': ['admin', 'committee'],
      'notice:suggestion:release': ['admin'],
    },
    settingsAccess: emptySettingsAccess,
    settingsSchema: emptySettingsSchema,
  },
  amenity: {
    core: false,
    defaultSettings: DEFAULT_AMENITY_SETTINGS,
    key: 'amenity',
    name: 'Amenity Booking',
    navigation: {
      admin: [
        {
          href: '/admin/amenities',
          label: 'Amenities',
          permission: 'amenity:list',
        },
      ],
      resident: [
        { href: '/amenities', label: 'Amenities', permission: 'amenity:list' },
      ],
      committee: [
        {
          href: '/admin/amenities',
          label: 'Amenities',
          permission: 'amenity:list',
        },
      ],
    },
    permissions: {
      'amenity:list': ['admin', 'committee', 'resident'],
      'amenity:manage': ['admin'],
      'amenity:book': ['admin', 'resident'],
      'amenity:cancel': ['admin', 'resident'],
      'amenity:inspect': ['admin', 'hk_supervisor'],
      'amenity:programme:manage': ['admin'],
      'amenity:programme:enrol': ['resident'],
      'amenity:programme:read': ['admin', 'committee', 'resident'],
    },
    settingsAccess: {
      resident_calendar_identity: 'admin',
      deposit_confirmation_policy: 'admin',
      equipment_hire_enabled: 'admin',
      damage_mode: 'admin',
    },
    settingsSchema: amenitySettingsSchema,
  },
  directory: {
    core: false,
    defaultSettings: emptySettings,
    key: 'directory',
    name: 'Resident & Vehicle Directory',
    navigation: {
      admin: [
        {
          href: '/admin/directory',
          label: 'Directory',
          permission: 'directory:list',
        },
      ],
      resident: [
        {
          href: '/directory',
          label: 'Directory',
          permission: 'directory:list',
        },
      ],
      committee: [
        {
          href: '/admin/directory',
          label: 'Directory',
          permission: 'directory:list',
        },
      ],
      guard: [
        {
          href: '/guard/directory',
          label: 'Vehicle Lookup',
          permission: 'directory:lookup_vehicle',
        },
      ],
    },
    permissions: {
      'directory:list': ['admin', 'committee', 'resident'],
      'directory:manage': ['admin'],
      'directory:manage_household': ['resident'],
      'directory:lookup_vehicle': ['guard'],
    },
    settingsAccess: emptySettingsAccess,
    settingsSchema: emptySettingsSchema,
  },
};
