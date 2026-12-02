// Provide role-specific onboarding paths for the Homeish help centre.
import type { ModuleKey } from '../modules/module-types';
import type { SocietyRole } from '../permissions';
import type { HelpLink } from './articles';

export const GETTING_STARTED_STAGES = ['setup', 'enter', 'read'] as const;
export type GettingStartedStage = (typeof GETTING_STARTED_STAGES)[number];

export const GETTING_STARTED_STAGE_LABELS: Readonly<
  Record<GettingStartedStage, string>
> = {
  setup: 'Set up once',
  enter: 'Enter data',
  read: 'Read the dashboard',
};

export interface GettingStartedLink extends HelpLink {
  module: ModuleKey;
}

export interface GettingStartedStep {
  stage: GettingStartedStage;
  text: string;
  links: readonly GettingStartedLink[];
}

export const GETTING_STARTED_PATHS: Readonly<
  Record<SocietyRole, readonly GettingStartedStep[]>
> = {
  admin: [
    {
      stage: 'setup',
      text: 'Check society settings, add blocks and units, then add members.',
      links: [
        { href: '/admin/settings', label: 'Settings', module: 'core' },
        { href: '/admin/structure', label: 'Structure', module: 'core' },
        { href: '/admin/members', label: 'Members', module: 'core' },
      ],
    },
    {
      stage: 'enter',
      text: 'Record bills, notices and requests as they happen.',
      links: [
        { href: '/admin/billing', label: 'Billing', module: 'billing' },
        { href: '/admin/notices', label: 'Notices', module: 'notice' },
        {
          href: '/admin/requests',
          label: 'Requests',
          module: 'service_request',
        },
      ],
    },
    {
      stage: 'read',
      text: 'Open Analytics to see the society numbers in one place.',
      links: [{ href: '/admin/analytics', label: 'Analytics', module: 'core' }],
    },
  ],
  committee: [
    {
      stage: 'setup',
      text: 'Check your name and language in your profile.',
      links: [{ href: '/profile', label: 'Profile', module: 'core' }],
    },
    {
      stage: 'enter',
      text: 'Record requests, notices and expenses on the screens your society uses.',
      links: [
        {
          href: '/admin/requests',
          label: 'Requests',
          module: 'service_request',
        },
        { href: '/admin/notices', label: 'Notices', module: 'notice' },
        { href: '/admin/expenses', label: 'Expenses', module: 'expense' },
      ],
    },
    {
      stage: 'read',
      text: 'Open Analytics to see the society numbers in one place.',
      links: [{ href: '/admin/analytics', label: 'Analytics', module: 'core' }],
    },
  ],
  resident: [
    {
      stage: 'setup',
      text: 'Check your profile and the people in your household.',
      links: [
        { href: '/profile', label: 'Profile', module: 'core' },
        { href: '/household', label: 'Household', module: 'core' },
      ],
    },
    {
      stage: 'enter',
      text: 'Raise requests and book amenities when you need them.',
      links: [
        {
          href: '/requests/new',
          label: 'New request',
          module: 'service_request',
        },
        { href: '/amenities', label: 'Amenities', module: 'amenity' },
      ],
    },
    {
      stage: 'read',
      text: 'Your home screen shows what needs attention. Open Bills and Notices for details.',
      links: [
        { href: '/bills', label: 'Bills', module: 'billing' },
        { href: '/notices', label: 'Notices', module: 'notice' },
      ],
    },
  ],
  guard: [
    {
      stage: 'setup',
      text: 'Sign in on the gate device and open the gate screen.',
      links: [{ href: '/guard', label: 'Gate', module: 'core' }],
    },
    {
      stage: 'enter',
      text: 'Record visitors and parcels as they arrive.',
      links: [
        { href: '/guard/visitors', label: 'Visitors', module: 'visitor' },
        { href: '/guard/deliveries', label: 'Deliveries', module: 'delivery' },
      ],
    },
    {
      stage: 'read',
      text: 'The gate screen shows what is waiting at the gate.',
      links: [{ href: '/guard', label: 'Gate', module: 'core' }],
    },
  ],
  hk_supervisor: [
    {
      stage: 'setup',
      text: 'Check your name and language in your profile.',
      links: [{ href: '/profile', label: 'Profile', module: 'core' }],
    },
    {
      stage: 'enter',
      text: 'Record daily checks and log requests for problems you find.',
      links: [
        {
          href: '/housekeeping/rounds',
          label: 'Daily checks',
          module: 'service_request',
        },
        {
          href: '/housekeeping/requests/new',
          label: 'Log a request',
          module: 'service_request',
        },
      ],
    },
    {
      stage: 'read',
      text: 'The housekeeping screen shows your stock and recent activity.',
      links: [
        {
          href: '/housekeeping',
          label: 'Housekeeping',
          module: 'housekeeping',
        },
      ],
    },
  ],
};
