// Define one cohesive group of module metadata for the central registry.
// Single source of truth for module metadata, settings hooks, navigation and permissions.
import {
  billingSettingsSchema,
  DEFAULT_BILLING_SETTINGS,
} from '@/modules/billing/schemas/validation';
import {
  DEFAULT_SERVICE_REQUEST_SETTINGS,
  serviceRequestSettingsSchema,
} from '@/modules/service-requests/schemas/validation';
import {
  DEFAULT_STAFF_SETTINGS,
  staffSettingsSchema,
} from '../../modules/staff/schemas/validation';
import { type ModuleKey } from './module-types';
import type { ModuleDefinition } from './registry-shared';
import {
  deliverySettingsSchema,
  visitorSettingsSchema,
} from './registry-shared';

export const ResidentModules: Readonly<
  Partial<Record<ModuleKey, ModuleDefinition>>
> = {
  visitor: {
    core: false,
    defaultSettings: {
      approval_timeout_minutes: 3,
      overstay_hours: 12,
      photo_required: false,
      guard_override_allowed: false,
      phone_required: false,
    },
    key: 'visitor',
    name: 'Visitor Management',
    navigation: {
      admin: [
        {
          href: '/admin/visitors',
          label: 'Visitors',
          permission: 'visitor:list',
        },
      ],
      committee: [
        {
          href: '/admin/visitors',
          label: 'Visitors',
          permission: 'visitor:list',
        },
      ],
      guard: [
        {
          href: '/guard/visitors',
          label: 'Visitors',
          permission: 'visitor:list',
        },
      ],
      resident: [
        { href: '/visitors', label: 'Visitors', permission: 'visitor:list' },
      ],
    },
    permissions: {
      'visitor:list': ['admin', 'committee', 'guard', 'resident'],
      'visitor:create': ['admin', 'guard'],
      'visitor:decide': ['resident'],
      'visitor:override': ['guard'],
      'visitor:check_in': ['admin', 'guard'],
      'visitor:preapproval:create': ['resident'],
      'visitor:preapproval:cancel': ['admin', 'committee', 'resident'],
      'visitor:frequent:manage': ['resident'],
      'visitor:blacklist:read': ['admin', 'committee', 'guard'],
      'visitor:blacklist:manage': ['admin'],
      'visitor:settings:manage': ['admin'],
    },
    settingsAccess: { visitor: 'admin' },
    settingsSchema: visitorSettingsSchema,
  },
  delivery: {
    core: false,
    defaultSettings: {
      response_timeout_minutes: 3,
      uncollected_days: 3,
      leave_at_gate_enabled: true,
      multiple_desks_enabled: false,
      later_damage_photo_enabled: false,
    },
    key: 'delivery',
    name: 'Delivery Management',
    navigation: {
      admin: [
        {
          href: '/admin/deliveries',
          label: 'Deliveries',
          permission: 'delivery:list',
        },
      ],
      committee: [
        {
          href: '/admin/deliveries',
          label: 'Deliveries',
          permission: 'delivery:list',
        },
      ],
      guard: [
        {
          href: '/guard/deliveries',
          label: 'Deliveries',
          permission: 'delivery:list',
        },
      ],
      resident: [
        {
          href: '/deliveries',
          label: 'Deliveries',
          permission: 'delivery:list',
        },
      ],
    },
    permissions: {
      'delivery:list': ['admin', 'committee', 'guard', 'resident'],
      'delivery:create': ['admin', 'guard'],
      'delivery:respond': ['resident'],
      'delivery:override': ['guard'],
      'delivery:collect': ['guard'],
      'delivery:household': ['resident'],
      'delivery:desk': ['guard'],
      'delivery:cases': ['admin'],
      'delivery:export': ['admin'],
      'delivery:summary': ['admin', 'committee'],
      'delivery:preference:read': ['admin', 'committee', 'resident'],
      'delivery:preference:manage': ['resident'],
      'delivery:announce': ['resident'],
      'delivery:settings:manage': ['admin'],
    },
    settingsAccess: {
      delivery: 'admin',
      multiple_desks_enabled: 'admin',
      later_damage_photo_enabled: 'admin',
    },
    settingsSchema: deliverySettingsSchema,
  },
  billing: {
    core: false,
    defaultSettings: DEFAULT_BILLING_SETTINGS,
    key: 'billing',
    name: 'Maintenance, Fines & Payments',
    navigation: {
      admin: [
        {
          href: '/admin/billing',
          label: 'Billing',
          permission: 'billing:charges:read',
        },
      ],
      committee: [
        {
          href: '/admin/billing',
          label: 'Billing',
          permission: 'billing:charges:read',
        },
      ],
      resident: [
        {
          href: '/bills',
          label: 'Bills',
          permission: 'billing:bills:read',
        },
      ],
    },
    permissions: {
      'billing:charges:read': ['admin', 'committee'],
      'billing:charges:manage': ['admin'],
      'billing:settings:manage': ['admin'],
      'billing:bills:read': ['admin', 'committee', 'resident'],
      'billing:bills:manage': ['admin'],
      'billing:ledger:read': ['admin', 'committee', 'resident'],
      'billing:payments:read': ['admin', 'committee', 'resident'],
      'billing:payments:manage': ['admin'],
      'billing:payments:submit': ['resident'],
      'billing:payment_details:read': [
        'admin',
        'committee',
        'guard',
        'hk_supervisor',
        'resident',
      ],
      'billing:payment_details:manage': ['admin'],
      'billing:monthly_report:export': ['admin'],
      'billing:dues_follow_up:read': ['admin'],
      'billing:waivers:review': ['committee'],
    },
    settingsAccess: {
      due_day_of_month: 'admin',
      rounding: 'admin',
      billing: 'developer',
      correction_committee_alert: 'admin',
      waiver_committee_approval: 'admin',
    },
    settingsSchema: billingSettingsSchema,
  },
  service_request: {
    core: false,
    defaultSettings: DEFAULT_SERVICE_REQUEST_SETTINGS,
    key: 'service_request',
    name: 'Service Requests',
    navigation: {
      admin: [
        {
          href: '/admin/requests',
          label: 'Requests',
          permission: 'request:list',
        },
      ],
      committee: [
        {
          href: '/admin/requests',
          label: 'Requests',
          permission: 'request:list',
        },
      ],
      resident: [
        { href: '/requests', label: 'Requests', permission: 'request:list' },
      ],
      hk_supervisor: [
        {
          href: '/housekeeping/requests/new',
          label: 'Log a Request',
          permission: 'request:log',
        },
        {
          href: '/housekeeping/rounds',
          label: 'Daily Checks',
          permission: 'request:rounds',
        },
      ],
      guard: [
        {
          href: '/guard/rounds',
          label: 'Daily Checks',
          permission: 'request:rounds',
        },
      ],
    },
    permissions: {
      'request:list': ['admin', 'committee', 'resident'],
      'request:create': ['admin', 'resident'],
      'request:categories:manage': ['admin'],
      'request:assign': ['admin'],
      'request:update': ['admin', 'committee', 'resident'],
      'request:reject': ['admin'],
      'request:close': ['resident'],
      'request:rate': ['resident'],
      'request:upvote': ['resident'],
      'request:comment': ['admin', 'committee', 'resident'],
      'request:assignees:list': ['admin'],
      'request:report': ['admin', 'committee'],
      'request:log': ['admin', 'hk_supervisor'],
      'request:hold': ['admin'],
      'request:priority': ['admin'],
      'request:rounds': ['admin', 'hk_supervisor', 'guard'],
      'request:rounds:manage': ['admin'],
      'request:recheck': ['admin', 'hk_supervisor'],
      'request:escalation:respond': ['admin', 'committee'],
      'request:repair:participate': ['resident'],
      'request:repair:verify': ['admin', 'hk_supervisor'],
    },
    settingsAccess: { auto_close_days: 'developer' },
    settingsSchema: serviceRequestSettingsSchema,
  },
  staff: {
    core: false,
    defaultSettings: DEFAULT_STAFF_SETTINGS,
    key: 'staff',
    name: 'Staff Management',
    navigation: {
      admin: [
        { href: '/admin/staff', label: 'Staff', permission: 'staff:list' },
      ],
      guard: [
        {
          href: '/guard/staff',
          label: 'Staff Entry',
          permission: 'staff:gate',
        },
      ],
      resident: [{ href: '/staff', label: 'Staff', permission: 'staff:list' }],
      committee: [
        {
          href: '/admin/staff',
          label: 'Staff',
          permission: 'staff:notes:read',
        },
      ],
      hk_supervisor: [
        {
          href: '/housekeeping/staff',
          label: 'Staff Rota',
          permission: 'staff:summary',
        },
      ],
    },
    permissions: {
      'staff:list': ['admin', 'resident'],
      'staff:manage': ['admin'],
      'staff:review': ['admin'],
      'staff:settings:manage': ['admin'],
      'staff:register': ['resident'],
      'staff:attendance': ['admin', 'resident'],
      'staff:day_block': ['resident'],
      'staff:gate': ['guard'],
      'staff:notes:read': ['admin', 'committee'],
      'staff:notes:manage': ['admin'],
      'staff:summary': ['admin', 'committee', 'hk_supervisor'],
      'staff:plan': ['admin', 'hk_supervisor'],
      'staff:record': ['admin', 'hk_supervisor'],
      'staff:sign': ['admin'],
      'staff:export': ['admin'],
      'staff:visits': ['resident'],
    },
    settingsAccess: {
      delegation_enabled: 'admin',
      manager_title: 'admin',
      publication_policy: 'admin',
      strict_overdue_clearance: 'admin',
    },
    settingsSchema: staffSettingsSchema,
  },
};
