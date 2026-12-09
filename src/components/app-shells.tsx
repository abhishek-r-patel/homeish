// Responsive role shells and navigation for resident, staff, guard and developer routes.
'use client';

import Link from 'next/link';

import type { ReactNode } from 'react';

import {
  RiBarChart2Line,
  RiBuilding2Line,
  RiHeartPulseLine,
  RiHistoryLine,
  RiMegaphoneLine,
  RiPuzzleLine,
  RiShieldFlashLine,
} from '@remixicon/react';

import type { ModuleKey, RoleNavigationItem } from '../core/modules';

import type { PermissionMaps } from '../core/permissions';

import type { SocietyRole } from '../core/permissions';

import type { MessageValues } from '../core/i18n/messages';

import { ModuleIcon } from './ui/module-icon';

import { type WorkspaceQuickAction } from './home/workspace-tools';

import type { WorkspaceSearchResult } from '../core/home/workspace-discovery';

import type { ServerActionResult } from '../core/actions/server-action';

export type SocietyShellProps = {
  activeSocietyId?: string;
  societyContact?: SocietyContact | null;
  children: ReactNode;
  demoNextResetDay?: string | null;
  enabledModules?: readonly ModuleKey[];
  isDemo?: boolean;
  onSocietyChange?: (societyId: string) => void;
  switchSociety?: (societyId: string) => Promise<{
    ok: boolean;
    message?: string;
  }>;
  switchPlace?: (input: {
    societyId: string;
    unitId?: string | null;
    allFlats?: boolean;
  }) => Promise<{ ok: boolean; message?: string }>;
  places?: readonly PlaceOption[];
  quickActions?: readonly WorkspaceQuickAction[];
  workspaceSearchAction?: (
    input: unknown,
  ) => Promise<ServerActionResult<WorkspaceSearchResult>>;
  permissionMaps?: PermissionMaps;
  role: SocietyRole;
  // Petty-cash custody is per person (P39), so it is not a role navigation item.
  showPettyCash?: boolean;
  societies?: readonly SocietyOption[];
  unreadNotifications?: number;
};

export type SocietyOption = {
  id: string;
  name: string;
};

export type SocietyContact = {
  name: string;
  address: string | null;
  city: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
};

export type PlaceOption = {
  societyId: string;
  societyName: string;
  href: string;
  label: string;
  active?: boolean;
  allFlats?: boolean;
  unitId?: string | null;
};

export type Translate = (source: string, values?: MessageValues) => string;

export type RemixLineIcon = typeof RiBuilding2Line;

export type ShellNavigationItem = {
  href: string;
  icon: string;
  label: string;
  moduleKey?: ModuleKey;
  section: string;
  sectionHref?: string;
};

export const DEVELOPER_NAVIGATION: readonly ShellNavigationItem[] = [
  {
    href: '/developer',
    icon: 'S',
    label: 'Societies',
    section: 'Platform',
  },
  {
    href: '/developer/modules',
    icon: 'M',
    label: 'Modules',
    section: 'Platform',
  },
  {
    href: '/developer/whats-new',
    icon: 'N',
    label: "What's New",
    section: 'Platform',
  },
  {
    href: '/developer/usage',
    icon: 'U',
    label: 'Usage',
    section: 'Platform',
  },
  {
    href: '/developer/errors',
    icon: 'E',
    label: 'Error Logs',
    section: 'Operations',
  },
  {
    href: '/developer/support',
    icon: 'S',
    label: 'Support Tickets',
    section: 'Operations',
  },
  {
    href: '/developer/audit',
    icon: 'A',
    label: 'Audit Logs',
    section: 'Operations',
  },
  {
    href: '/developer/health',
    icon: 'H',
    label: 'Health',
    section: 'Operations',
  },
];

export function isActivePath(pathname: string, href: string) {
  const isRoleHome = [
    '/',
    '/admin',
    '/developer',
    '/guard',
    '/home',
    '/housekeeping',
  ].includes(href);
  return pathname === href || (!isRoleHome && pathname.startsWith(`${href}/`));
}

export function getShellPathSegments(pathname: string) {
  if (pathname === '/housekeeping/requests/new') {
    return ['housekeeping', 'new'];
  }
  return pathname.split('/').filter(Boolean);
}

const ROUTE_LABELS: Readonly<Record<string, string>> = {
  actions: 'Actions',
  admin: 'Dashboard',
  amc: 'AMC',
  amenities: 'Amenities',
  analytics: 'Analytics',
  assets: 'Assets',
  audit: 'Audit Logs',
  bills: 'Bills',
  categories: 'Categories',
  community: 'Community',
  deliveries: 'Deliveries',
  developer: 'Developer',
  directory: 'Directory',
  documents: 'Documents',
  edit: 'Edit',
  errors: 'Error Logs',
  events: 'Events',
  expenses: 'Expenses',
  generate: 'Generate',
  guard: 'Gate',
  guards: 'Guards',
  groups: 'Groups',
  health: 'Health',
  home: 'Home',
  'home-services': 'Home Services',
  household: 'Household',
  housekeeping: 'Housekeeping',
  jobs: 'Jobs',
  login: 'Sign In',
  marketplace: 'Marketplace',
  meetings: 'Meetings',
  members: 'People',
  metering: 'Meters',
  mine: 'My Listings',
  mutes: 'Mutes',
  new: 'New',
  notices: 'Notices',
  notifications: 'Notifications',
  parking: 'Parking',
  patrol: 'Patrol',
  polls: 'Polls',
  posts: 'Posts',
  print: 'Print',
  profile: 'Profile',
  support: 'Support Tickets',
  pay: 'Pay',
  representatives: 'Representatives',
  reports: 'Reports',
  register: 'Register',
  requests: 'Requests',
  settings: 'Settings',
  setup: 'Setup',
  sos: 'Emergency',
  staff: 'Staff',
  structure: 'Structure',
  units: 'Units',
  tenancy: 'Tenancy',
  vendors: 'Vendors',
  vehicle: 'Vehicle Lookup',
  visitors: 'Visitors',
  users: 'Users',
  erase: 'Erase',
};

function displayLabel(segment: string) {
  return (
    ROUTE_LABELS[segment] ??
    segment
      .replaceAll('_', ' ')
      .replace(/^\w/, (letter) => letter.toUpperCase())
  );
}

export function translateRouteLabel(segment: string, translate: Translate) {
  const label = ROUTE_LABELS[segment];
  if (!label) return displayLabel(segment);
  return translate(label);
}

const DEVELOPER_ICONS: Readonly<Record<string, RemixLineIcon>> = {
  '/developer': RiBuilding2Line,
  '/developer/audit': RiHistoryLine,
  '/developer/errors': RiShieldFlashLine,
  '/developer/health': RiHeartPulseLine,
  '/developer/modules': RiPuzzleLine,
  '/developer/usage': RiBarChart2Line,
  '/developer/whats-new': RiMegaphoneLine,
};

export function NavigationIcon({ item }: { item: ShellNavigationItem }) {
  if (item.moduleKey) {
    return <ModuleIcon moduleKey={item.moduleKey} navigationHref={item.href} />;
  }
  const DeveloperIcon = DEVELOPER_ICONS[item.href];
  if (DeveloperIcon) {
    return <DeveloperIcon aria-hidden="true" className="size-6 shrink-0" />;
  }
  return (
    <span
      aria-hidden="true"
      className="flex size-6 shrink-0 items-center justify-center text-body-strong"
    >
      {item.icon}
    </span>
  );
}

export function normalizeRoleNavigation(
  items: readonly (Omit<RoleNavigationItem, 'permission' | 'topic'> &
    Partial<Pick<RoleNavigationItem, 'topic'>>)[],
  role: SocietyRole,
  translate: Translate,
): ShellNavigationItem[] {
  return items.map((item) => {
    const section = item.topic ?? item.section ?? 'Other';
    return {
      href: item.href,
      icon: item.moduleKey,
      label: translate(item.label),
      moduleKey: item.moduleKey,
      section: translate(section),
      ...(role === 'admin' || role === 'committee'
        ? {
            sectionHref: `/admin/groups/${encodeURIComponent(section.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-'))}`,
          }
        : {}),
    };
  });
}

export function Breadcrumbs({
  pathname,
  translate,
}: {
  pathname: string;
  translate: Translate;
}) {
  const segments = getShellPathSegments(pathname);

  if (segments.length <= 2) {
    return null;
  }

  return (
    <nav
      aria-label={translate('Breadcrumb')}
      className="mt-space-1 hidden expanded:block"
    >
      <ol className="flex flex-wrap items-center gap-space-2 text-caption text-ink-muted">
        {segments.map((segment, index) => {
          const href = `/${segments.slice(0, index + 1).join('/')}`;
          const current = index === segments.length - 1;
          return (
            <li className="flex items-center gap-space-2" key={href}>
              {index > 0 ? <span aria-hidden="true">/</span> : null}
              {current ? (
                <span aria-current="page">
                  {translateRouteLabel(segment, translate)}
                </span>
              ) : (
                <Link
                  className="underline-offset-2 hover:underline"
                  href={href}
                >
                  {translateRouteLabel(segment, translate)}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
