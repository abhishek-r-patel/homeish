// Responsive role shells and navigation for resident, staff, guard and developer routes.
'use client';

import { SosAlertBanner } from '@/modules/sos/components/alert-banner';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { getRoleNavigation, getRoleTabs } from '../core/modules';
import { useLanguage } from './language-provider';
import { LanguageSelector } from './language-selector';

import {
  DEVELOPER_NAVIGATION,
  normalizeRoleNavigation,
  type SocietyShellProps,
  type Translate,
} from './app-shells';
import { AppFooter } from './app-footer';
import { BottomNavigation, MoreMenu, SideNavigation } from './shell-navigation';
import { TopBar } from './shell-topbar';

export function SocietyShell({
  activeSocietyId,
  children,
  demoNextResetDay = null,
  enabledModules = ['core'],
  isDemo = false,
  onSocietyChange,
  places = [],
  permissionMaps,
  role,
  quickActions = [],
  workspaceSearchAction,
  switchSociety,
  switchPlace,
  showPettyCash = false,
  societies = [],
  societyContact,
  unreadNotifications,
}: SocietyShellProps) {
  const { locale, translate } = useLanguage();
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [railExpanded, setRailExpanded] = useState(false);
  const isResident = role === 'resident';
  const isGuard = role === 'guard';
  const isStaff =
    role === 'admin' || role === 'committee' || role === 'hk_supervisor';
  const navigation = normalizeRoleNavigation(
    [
      ...getRoleNavigation([role], enabledModules, permissionMaps),
      ...(showPettyCash
        ? [
            {
              href: '/petty-cash',
              label: 'Petty cash',
              moduleKey: 'expense' as const,
            },
          ]
        : []),
    ],
    role,
    translate,
  );
  const fixedTabs = getRoleTabs(role, enabledModules, permissionMaps);
  const tabHrefs = new Set(fixedTabs.slice(0, 3).map((item) => item.href));
  const tabs = navigation.filter((item) => tabHrefs.has(item.href));
  const moreItems = navigation.filter((item) => !tabHrefs.has(item.href));
  const showSidebar = isResident || isStaff;
  const rootHref = isResident ? '/home' : isGuard ? '/guard' : '/admin';
  const shellMainClasses = isResident
    ? 'mx-auto w-full max-w-content-default'
    : isGuard
      ? 'mx-auto w-full max-w-content-narrow'
      : 'w-full max-w-content-wide';
  const marginClasses = isResident
    ? 'expanded:ml-64'
    : railExpanded
      ? 'medium:ml-64 expanded:ml-64'
      : 'medium:ml-16 expanded:ml-64';
  const bottomPadding = isResident
    ? 'pb-24 medium:pb-24 expanded:pb-space-6'
    : isGuard
      ? 'pb-space-6'
      : 'pb-24 medium:pb-space-6';

  return (
    <div className="min-h-dvh bg-paper text-ink" lang={locale}>
      <a
        aria-label={translate('Skip to content')}
        className="sr-only focus:not-sr-only focus:fixed focus:left-space-4 focus:top-space-4 focus:z-50 focus:rounded-md focus:bg-surface focus:p-space-3"
        href="#main-content"
      >
        {translate('Skip to content')}
      </a>
      <TopBar
        activeSocietyId={activeSocietyId}
        homeHref={rootHref}
        onSocietyChange={onSocietyChange}
        pathname={pathname}
        places={places}
        switchSociety={switchSociety}
        switchPlace={switchPlace}
        quickActions={quickActions}
        workspaceSearchAction={workspaceSearchAction}
        role={role}
        translate={translate}
        societies={societies}
        unreadNotifications={unreadNotifications}
        createOpen={createOpen}
        onCreateOpenChange={setCreateOpen}
      />
      {showSidebar ? (
        <SideNavigation
          collapsed={!isResident && !railExpanded}
          items={navigation}
          onToggle={
            isResident
              ? undefined
              : () => setRailExpanded((expanded) => !expanded)
          }
          pathname={pathname}
          topicHref={
            role === 'admin' || role === 'committee'
              ? (topic) =>
                  `/admin/groups/${encodeURIComponent(topic.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-'))}`
              : undefined
          }
          desktopOnly={isResident}
          translate={translate}
        />
      ) : null}
      <div className={marginClasses}>
        <main
          className={`min-h-[calc(100dvh-3.5rem)] px-space-4 py-space-5 medium:px-space-5 medium:py-space-6 expanded:min-h-[calc(100dvh-4rem)] ${bottomPadding} ${shellMainClasses} ${isGuard ? 'pt-space-6' : ''}`}
          id="main-content"
        >
          {isDemo ? (
            <div
              className="mb-space-4 flex flex-wrap items-center justify-between gap-space-3 rounded-md border border-info bg-info-tint px-space-4 py-space-3 text-caption text-info"
              role="status"
            >
              <span>
                {translate(
                  demoNextResetDay
                    ? 'Demo — all data is made up and resets on {date}.'
                    : 'Demo — all data is made up. The scheduled reset is paused.',
                  demoNextResetDay
                    ? {
                        date: new Intl.DateTimeFormat(locale, {
                          day: 'numeric',
                          month: 'long',
                        }).format(
                          new Date(`${demoNextResetDay}T12:00:00+05:30`),
                        ),
                      }
                    : undefined,
                )}
              </span>
              <Link
                className="min-h-11 content-center font-semibold underline underline-offset-2"
                href="/"
              >
                {translate('Switch role')}
              </Link>
            </div>
          ) : null}
          {isGuard || enabledModules.includes('sos') ? (
            <SosAlertBanner alarm={isGuard} />
          ) : null}
          {children}
        </main>
        {!isGuard ? (
          <AppFooter
            className={`mx-auto hidden px-space-4 expanded:block ${shellMainClasses}`}
            contact={societyContact}
            translate={translate}
          />
        ) : null}
      </div>
      {!isGuard ? (
        <BottomNavigation
          items={tabs}
          onOpenCreate={() => setCreateOpen(true)}
          onOpenMore={() => setMoreOpen(true)}
          pathname={pathname}
          moreOpen={moreOpen}
          translate={translate}
        />
      ) : null}
      <MoreMenu
        activeSocietyId={activeSocietyId}
        footer={
          isGuard ? null : (
            <AppFooter
              contact={societyContact}
              includeHelp={false}
              translate={translate}
            />
          )
        }
        items={moreItems}
        onSocietyChange={onSocietyChange}
        onOpenChange={setMoreOpen}
        open={moreOpen}
        places={places}
        switchSociety={switchSociety}
        switchPlace={switchPlace}
        societies={societies}
        title={translate('More')}
        translate={translate}
      />
    </div>
  );
}

export function ResidentShell(props: Omit<SocietyShellProps, 'role'>) {
  return <SocietyShell {...props} role="resident" />;
}

export function AdminShell(props: Omit<SocietyShellProps, 'role'>) {
  return <SocietyShell {...props} role="admin" />;
}

export function CommitteeShell(props: Omit<SocietyShellProps, 'role'>) {
  return <SocietyShell {...props} role="committee" />;
}

export function GuardShell(props: Omit<SocietyShellProps, 'role'>) {
  return <SocietyShell {...props} role="guard" />;
}

export function HousekeepingShell(props: Omit<SocietyShellProps, 'role'>) {
  return <SocietyShell {...props} role="hk_supervisor" />;
}

export function DeveloperShell({
  children,
  isDemo = false,
}: {
  children: ReactNode;
  isDemo?: boolean;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [railExpanded, setRailExpanded] = useState(false);
  const developerItems = DEVELOPER_NAVIGATION;
  const translate: Translate = (source) => source;

  return (
    <div className="min-h-dvh bg-paper text-ink" data-surface="developer">
      <a
        aria-label="Skip to content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-space-4 focus:top-space-4 focus:z-50 focus:rounded-md focus:bg-surface focus:p-space-3"
        href="#main-content"
      >
        Skip to content
      </a>
      <TopBar
        developerAccent
        homeHref="/developer"
        menuLabel="Open developer navigation"
        menuOpen={menuOpen}
        onOpenMenu={() => setMenuOpen(true)}
        pathname={pathname}
        role="developer"
        translate={translate}
      />
      <SideNavigation
        collapsed={!railExpanded}
        developerAccent
        items={developerItems}
        onToggle={() => setRailExpanded((expanded) => !expanded)}
        pathname={pathname}
        translate={translate}
      />
      <div
        className={
          railExpanded
            ? 'medium:ml-64 expanded:ml-64'
            : 'medium:ml-16 expanded:ml-64'
        }
      >
        <main
          className="min-h-[calc(100dvh-3.5rem)] px-space-4 py-space-5 pb-space-8 text-ink medium:px-space-5 medium:py-space-6 expanded:min-h-[calc(100dvh-4rem)]"
          id="main-content"
        >
          {isDemo ? (
            <div
              className="mb-space-4 flex flex-wrap items-center justify-between gap-space-3 rounded-md border border-info bg-info-tint px-space-4 py-space-3 text-caption text-info"
              role="status"
            >
              <span>
                Demo — all data is made up and resets on the configured
                schedule.
              </span>
              <Link
                className="min-h-11 content-center font-semibold underline underline-offset-2"
                href="/"
              >
                Switch role
              </Link>
            </div>
          ) : null}
          {children}
        </main>
      </div>
      <MoreMenu
        items={developerItems}
        onOpenChange={setMenuOpen}
        open={menuOpen}
        showAccountActions={false}
        title="Developer Menu"
        translate={translate}
      />
    </div>
  );
}

export function AuthShell({ children }: { children: ReactNode }) {
  const { locale } = useLanguage();
  return (
    <main
      className="flex min-h-dvh flex-col items-center justify-center gap-space-5 bg-paper bg-[radial-gradient(circle_at_top,var(--color-brand-tint),transparent_38rem)] px-space-4 py-space-6"
      lang={locale}
    >
      <LanguageSelector />
      <Link className="text-title font-semibold text-brand" href="/">
        Homeish
      </Link>
      <section className="w-full max-w-content-narrow rounded-lg border border-rule border-t-4 border-t-brand bg-surface p-space-5 shadow-float medium:p-space-6">
        {children}
      </section>
    </main>
  );
}
