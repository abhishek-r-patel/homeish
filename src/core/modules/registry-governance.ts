// Define one cohesive group of module metadata for the central registry.
// Single source of truth for module metadata, settings hooks, navigation and permissions.
import {
  DEFAULT_DOCUMENT_SETTINGS,
  documentSettingsSchema,
} from '@/modules/document/schemas/document-validation';
import {
  DEFAULT_EXPENSE_SETTINGS,
  expenseSettingsSchema,
} from '@/modules/expense/schemas/account-validation';
import {
  DEFAULT_SOS_SETTINGS,
  sosSettingsSchema,
} from '@/modules/sos/schemas/validation';
import {
  DEFAULT_TENANCY_SETTINGS,
  tenancySettingsSchema,
} from '@/modules/tenancy/schemas/moves/validation';
import {
  DEFAULT_PARKING_SETTINGS,
  parkingSettingsSchema,
} from '../../modules/parking/schemas/validation';
import { type ModuleKey } from './module-types';
import type { ModuleDefinition } from './registry-shared';
import { emptySettingsAccess } from './registry-shared';

export const GovernanceModules: Readonly<
  Partial<Record<ModuleKey, ModuleDefinition>>
> = {
  expense: {
    core: false,
    defaultSettings: DEFAULT_EXPENSE_SETTINGS,
    key: 'expense',
    name: 'Society Expenses & Accounts',
    navigation: {
      admin: [
        {
          href: '/admin/expenses',
          label: 'Accounts',
          permission: 'expense:list',
        },
      ],
      committee: [
        {
          href: '/admin/expenses',
          label: 'Accounts',
          permission: 'expense:list',
        },
      ],
      resident: [
        {
          href: '/budget',
          label: 'Budget',
          permission: 'expense:budget:read',
        },
      ],
    },
    permissions: {
      'expense:list': ['admin', 'committee'],
      'expense:manage': ['admin'],
      'expense:approve': ['committee'],
      'expense:budget:read': ['resident'],
    },
    // Admins change these through the validated expense setup screen.
    settingsAccess: {
      approval_threshold_paise: 'developer',
      billing_income_account_id: 'developer',
      budget_forecast_method: 'developer',
      budget_watch_percent: 'developer',
      budget_resident_summary: 'developer',
    },
    settingsSchema: expenseSettingsSchema,
  },
  tenancy: {
    core: false,
    defaultSettings: DEFAULT_TENANCY_SETTINGS,
    key: 'tenancy',
    name: 'Move-in, Move-out & Tenancy',
    navigation: {
      resident: [
        {
          href: '/tenancy',
          label: 'Move-in / Move-out',
          permission: 'tenancy:list',
        },
      ],
      admin: [
        {
          href: '/admin/tenancy',
          label: 'Move-in / Move-out',
          permission: 'tenancy:list',
        },
      ],
      committee: [
        {
          href: '/admin/tenancy',
          label: 'Moving Schedule',
          permission: 'tenancy:list',
        },
      ],
      guard: [
        {
          href: '/guard/tenancy',
          label: 'Moving Schedule',
          permission: 'tenancy:guard',
        },
      ],
    },
    permissions: {
      'tenancy:list': ['admin', 'committee', 'resident'],
      'tenancy:create': ['admin', 'resident'],
      'tenancy:consent': ['resident'],
      'tenancy:manage': ['admin'],
      'tenancy:applications:own': ['resident'],
      'tenancy:files': ['admin', 'resident'],
      'tenancy:permits:inspect': ['admin', 'hk_supervisor'],
      'tenancy:guard': ['guard'],
    },
    settingsAccess: {
      police_verification_required: 'admin',
      verification_tracking_enabled: 'admin',
      clearance_handover_basis: 'admin',
      clearance_agreement_evidence: 'admin',
      transfer_record_mode: 'admin',
      handover_final_noc_required: 'admin',
    },
    settingsSchema: tenancySettingsSchema,
  },
  document: {
    core: false,
    defaultSettings: DEFAULT_DOCUMENT_SETTINGS,
    key: 'document',
    name: 'Document Repository',
    navigation: {
      resident: [
        {
          href: '/documents',
          label: 'Documents',
          permission: 'document:list',
        },
      ],
      admin: [
        {
          href: '/admin/documents',
          label: 'Documents',
          permission: 'document:list',
        },
      ],
      committee: [
        {
          href: '/admin/documents',
          label: 'Documents',
          permission: 'document:list',
        },
      ],
    },
    permissions: {
      'document:list': ['admin', 'committee', 'resident'],
      'document:manage': ['admin'],
    },
    settingsAccess: emptySettingsAccess,
    settingsSchema: documentSettingsSchema,
  },
  parking: {
    core: false,
    defaultSettings: DEFAULT_PARKING_SETTINGS,
    key: 'parking',
    name: 'Parking',
    navigation: {
      resident: [
        { href: '/parking', label: 'Parking', permission: 'parking:list' },
      ],
      admin: [
        {
          href: '/admin/parking',
          label: 'Parking',
          permission: 'parking:list',
        },
      ],
      committee: [
        {
          href: '/admin/parking',
          label: 'Parking',
          permission: 'parking:list',
        },
      ],
      guard: [
        {
          href: '/guard/parking',
          label: 'Parking',
          permission: 'parking:guard',
        },
      ],
    },
    permissions: {
      'parking:list': ['admin', 'committee', 'resident'],
      'parking:manage': ['admin'],
      'parking:request': ['resident'],
      'parking:visitor_pass': ['resident'],
      'parking:report': ['guard', 'resident'],
      'parking:guard': ['guard'],
    },
    settingsAccess: { photo_retention_days: 'admin' },
    settingsSchema: parkingSettingsSchema,
  },
  sos: {
    core: false,
    defaultSettings: DEFAULT_SOS_SETTINGS,
    key: 'sos',
    name: 'Emergency & SOS',
    navigation: {
      resident: [{ href: '/sos', label: 'Emergency', permission: 'sos:raise' }],
      admin: [
        { href: '/admin/sos', label: 'Emergency', permission: 'sos:list' },
      ],
      committee: [
        { href: '/admin/sos', label: 'Emergency', permission: 'sos:list' },
      ],
      guard: [
        { href: '/guard/sos', label: 'Emergency', permission: 'sos:respond' },
      ],
    },
    permissions: {
      'sos:raise': ['guard', 'resident'],
      'sos:list': ['admin', 'committee', 'guard', 'resident'],
      'sos:respond': ['admin', 'committee', 'guard'],
      'sos:manage': ['admin'],
    },
    settingsAccess: {
      notify_guards: 'admin',
      notify_admins: 'admin',
      notify_committee: 'admin',
      resident_scope: 'admin',
    },
    settingsSchema: sosSettingsSchema,
  },
};
