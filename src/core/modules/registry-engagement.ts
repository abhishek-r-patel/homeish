// Define one cohesive group of module metadata for the central registry.
// Single source of truth for module metadata, settings hooks, navigation and permissions.
import {
  communitySettingsSchema,
  DEFAULT_COMMUNITY_SETTINGS,
} from '@/modules/community/schemas/validation-common';
import {
  DEFAULT_MAJOR_WORKS_SETTINGS,
  majorWorksSettingsSchema,
} from '@/modules/major-works/schemas/project-validation';
import {
  DEFAULT_VENDOR_SETTINGS,
  vendorSettingsSchema,
} from '@/modules/vendor/schemas/common';
import {
  assetSettingsSchema,
  DEFAULT_ASSET_SETTINGS,
} from '../../modules/asset/schemas/validation';
import {
  DEFAULT_EVENT_SETTINGS,
  eventSettingsSchema,
} from '../../modules/event/schemas/validation';
import {
  DEFAULT_HOME_SERVICES_SETTINGS,
  homeServicesSettingsSchema,
} from '../../modules/home-services/schemas/validation';
import {
  DEFAULT_MEETING_SETTINGS,
  meetingSettingsSchema,
} from '../../modules/meeting/schemas/validation';
import {
  DEFAULT_METERING_SETTINGS,
  meteringSettingsSchema,
} from '../../modules/metering/schemas/validation';
import {
  DEFAULT_PATROL_SETTINGS,
  patrolSettingsSchema,
} from '../../modules/patrol/schemas/validation';
import {
  DEFAULT_POLL_SETTINGS,
  pollSettingsSchema,
} from '../../modules/poll/schemas/validation';
import { type ModuleKey } from './module-types';
import type { ModuleDefinition } from './registry-shared';
import { emptySettingsAccess } from './registry-shared';

export const EngagementModules: Readonly<
  Partial<Record<ModuleKey, ModuleDefinition>>
> = {
  vendor: {
    core: false,
    defaultSettings: DEFAULT_VENDOR_SETTINGS,
    key: 'vendor',
    name: 'Vendors & Purchases',
    navigation: {
      admin: [
        { href: '/admin/vendors', label: 'Vendors', permission: 'vendor:list' },
      ],
      committee: [
        { href: '/admin/vendors', label: 'Vendors', permission: 'vendor:list' },
      ],
    },
    permissions: {
      'vendor:list': ['admin', 'committee'],
      'vendor:manage': ['admin'],
      'vendor:request': ['admin', 'committee'],
      'vendor:approve': ['admin', 'committee'],
      'vendor:rate': ['admin', 'committee'],
    },
    settingsAccess: {
      quote_threshold_paise: 'admin',
      quotes_above_threshold: 'admin',
      approvals_required: 'admin',
    },
    settingsSchema: vendorSettingsSchema,
  },
  patrol: {
    core: false,
    defaultSettings: DEFAULT_PATROL_SETTINGS,
    key: 'patrol',
    name: 'Guard Patrol',
    navigation: {
      admin: [
        { href: '/admin/patrol', label: 'Patrol', permission: 'patrol:list' },
      ],
      committee: [
        { href: '/admin/patrol', label: 'Patrol', permission: 'patrol:list' },
      ],
      guard: [
        { href: '/guard/patrol', label: 'Patrol', permission: 'patrol:guard' },
      ],
    },
    permissions: {
      'patrol:list': ['admin', 'committee'],
      'patrol:manage': ['admin'],
      'patrol:guard': ['guard'],
    },
    settingsAccess: { photo_retention_days: 'admin' },
    settingsSchema: patrolSettingsSchema,
  },
  metering: {
    core: false,
    defaultSettings: DEFAULT_METERING_SETTINGS,
    key: 'metering',
    name: 'Utility Metering',
    navigation: {
      resident: [
        { href: '/metering', label: 'Meters', permission: 'metering:list' },
      ],
      admin: [
        {
          href: '/admin/metering',
          label: 'Meters',
          permission: 'metering:list',
        },
      ],
      committee: [
        {
          href: '/admin/metering',
          label: 'Meters',
          permission: 'metering:list',
        },
      ],
      guard: [
        {
          href: '/guard/metering',
          label: 'Meters',
          permission: 'metering:record',
        },
      ],
    },
    permissions: {
      'metering:list': ['admin', 'committee', 'resident'],
      'metering:manage': ['admin'],
      'metering:record': ['admin', 'guard'],
      'metering:submit': ['resident'],
      'metering:resources:read': [
        'admin',
        'committee',
        'guard',
        'hk_supervisor',
      ],
      'metering:resources:manage': ['admin'],
      'metering:resources:submit': ['admin', 'guard', 'hk_supervisor'],
    },
    settingsAccess: emptySettingsAccess,
    settingsSchema: meteringSettingsSchema,
  },
  asset: {
    core: false,
    defaultSettings: DEFAULT_ASSET_SETTINGS,
    key: 'asset',
    name: 'Asset Register',
    navigation: {
      admin: [
        { href: '/admin/assets', label: 'Assets', permission: 'asset:list' },
      ],
      committee: [
        { href: '/admin/assets', label: 'Assets', permission: 'asset:list' },
      ],
    },
    permissions: {
      'asset:list': ['admin', 'committee'],
      'asset:manage': ['admin'],
    },
    settingsAccess: emptySettingsAccess,
    settingsSchema: assetSettingsSchema,
  },
  home_services: {
    core: false,
    defaultSettings: DEFAULT_HOME_SERVICES_SETTINGS,
    key: 'home_services',
    name: 'Home Services',
    navigation: {
      resident: [
        {
          href: '/home-services',
          label: 'Home Services',
          permission: 'home_services:list',
        },
      ],
      admin: [
        {
          href: '/admin/home-services',
          label: 'Home Services',
          permission: 'home_services:list',
        },
      ],
      committee: [
        {
          href: '/admin/home-services',
          label: 'Home Services',
          permission: 'home_services:list',
        },
      ],
    },
    permissions: {
      'home_services:list': ['admin', 'committee', 'resident'],
      'home_services:manage': ['admin'],
      'home_services:suggest': ['committee'],
      'home_services:rate': ['resident'],
    },
    settingsAccess: emptySettingsAccess,
    settingsSchema: homeServicesSettingsSchema,
  },
  poll: {
    core: false,
    defaultSettings: DEFAULT_POLL_SETTINGS,
    key: 'poll',
    name: 'Polls & Voting',
    navigation: {
      resident: [{ href: '/polls', label: 'Polls', permission: 'poll:vote' }],
      admin: [
        { href: '/admin/polls', label: 'Polls', permission: 'poll:list' },
      ],
      committee: [
        { href: '/admin/polls', label: 'Polls', permission: 'poll:list' },
      ],
    },
    permissions: {
      'poll:vote': ['resident'],
      'poll:list': ['admin', 'committee'],
      'poll:manage': ['admin'],
      'poll:advisory_response:draft': ['admin', 'committee'],
      'poll:advisory_response:publish': ['admin'],
    },
    settingsAccess: {
      tenant_voting_default: 'admin',
      official_voting_enabled: 'admin',
      official_legal_type: 'admin',
      dispute_window_days: 'admin',
      nomination_supporters_enabled: 'admin',
      multi_post_win_rule: 'admin',
    },
    settingsSchema: pollSettingsSchema,
  },
  meeting: {
    core: false,
    defaultSettings: DEFAULT_MEETING_SETTINGS,
    key: 'meeting',
    name: 'Meetings & AGM',
    navigation: {
      resident: [
        { href: '/meetings', label: 'Meetings', permission: 'meeting:attend' },
      ],
      admin: [
        {
          href: '/admin/meetings',
          label: 'Meetings',
          permission: 'meeting:list',
        },
      ],
      committee: [
        {
          href: '/admin/meetings',
          label: 'Meetings',
          permission: 'meeting:list',
        },
      ],
    },
    permissions: {
      'meeting:attend': ['resident'],
      'meeting:list': ['admin', 'committee'],
      'meeting:minutes': ['admin', 'committee'],
      'meeting:manage': ['admin'],
    },
    settingsAccess: {
      notice_days_agm: 'admin',
      notice_days_sgm: 'admin',
      notice_days_committee: 'admin',
      quorum_percent_units: 'admin',
      quorum_percent_committee: 'admin',
      action_owner_scope: 'admin',
    },
    settingsSchema: meetingSettingsSchema,
  },
  event: {
    core: false,
    defaultSettings: DEFAULT_EVENT_SETTINGS,
    key: 'event',
    name: 'Events & RSVPs',
    navigation: {
      resident: [
        { href: '/events', label: 'Events', permission: 'event:attend' },
      ],
      admin: [
        { href: '/admin/events', label: 'Events', permission: 'event:list' },
      ],
      committee: [
        { href: '/admin/events', label: 'Events', permission: 'event:list' },
      ],
    },
    permissions: {
      'event:attend': ['resident'],
      'event:list': ['admin', 'committee'],
      'event:manage': ['admin', 'committee'],
      'event:campaign:manage': ['admin'],
      'event:campaign:own': ['resident'],
      'event:campaign:summary': ['admin', 'committee', 'resident'],
    },
    settingsAccess: emptySettingsAccess,
    settingsSchema: eventSettingsSchema,
  },
  community: {
    core: false,
    defaultSettings: DEFAULT_COMMUNITY_SETTINGS,
    key: 'community',
    name: 'Community & Marketplace',
    navigation: {
      resident: [
        {
          href: '/community',
          label: 'Community',
          permission: 'community:participate',
        },
      ],
      admin: [
        {
          href: '/admin/community',
          label: 'Community',
          permission: 'community:moderate',
        },
      ],
    },
    permissions: {
      'community:participate': ['resident'],
      'community:moderate': ['admin'],
    },
    settingsAccess: {
      muted_can_edit_pending: 'admin',
      muted_can_report: 'admin',
      muted_can_renew: 'admin',
    },
    settingsSchema: communitySettingsSchema,
  },
  major_works: {
    core: false,
    defaultSettings: DEFAULT_MAJOR_WORKS_SETTINGS,
    key: 'major_works',
    name: 'Major Repairs & Redevelopment',
    navigation: {
      admin: [
        {
          href: '/admin/major-works',
          label: 'Major Works',
          permission: 'major_works:list',
        },
      ],
      committee: [
        {
          href: '/admin/major-works',
          label: 'Major Works',
          permission: 'major_works:list',
        },
      ],
      resident: [
        {
          href: '/major-works',
          label: 'Major Works',
          permission: 'major_works:resident_read',
        },
      ],
    },
    permissions: {
      'major_works:list': ['admin', 'committee'],
      'major_works:manage': ['admin'],
      'major_works:score': ['admin', 'committee'],
      'major_works:resident_read': ['resident'],
    },
    settingsAccess: { consent_method: 'admin' },
    settingsSchema: majorWorksSettingsSchema,
  },
};
