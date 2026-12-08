// Responsive role shells and navigation for resident, staff, guard and developer routes.
'use client';

import {
  RiAddLine,
  RiArrowDownSLine,
  RiMoreLine,
  RiSidebarFoldLine,
  RiSidebarUnfoldLine,
} from '@remixicon/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState, type ReactNode } from 'react';
import { SignOutButton } from './auth/sign-out-button';
import { Dialog } from './ui/dialog';

import {
  NavigationIcon,
  isActivePath,
  type PlaceOption,
  type ShellNavigationItem,
  type SocietyOption,
  type Translate,
} from './app-shells';

export function SideNavigation({
  dark = false,
  developerAccent = false,
  items,
  pathname,
  collapsed = false,
  onToggle,
  desktopOnly = false,
  translate,
}: {
  dark?: boolean;
  developerAccent?: boolean;
  items: readonly ShellNavigationItem[];
  pathname: string;
  collapsed?: boolean;
  onToggle?: () => void;
  desktopOnly?: boolean;
  translate: Translate;
}) {
  const sections = [...new Set(items.map((item) => item.section))];
  const navigationId = useId();
  const activeSection = items.find(
    (item) =>
      pathname === item.sectionHref || isActivePath(pathname, item.href),
  )?.section;
  const [closedSections, setClosedSections] = useState<readonly string[]>([]);
  const [previousPathname, setPreviousPathname] = useState(pathname);
  if (previousPathname !== pathname) {
    setPreviousPathname(pathname);
    setClosedSections((closed) =>
      closed.filter((section) => section !== activeSection),
    );
  }
  const surface = dark
    ? 'border-dev-label/30 bg-dev-bar text-surface'
    : developerAccent
      ? 'border-rule bg-surface/90 text-ink backdrop-blur-xl'
      : 'border-rule bg-surface/95 text-ink backdrop-blur-xl';

  return (
    <aside
      aria-label={translate('Primary navigation')}
      className={`fixed bottom-0 left-0 top-14 z-10 hidden flex-col border-r pt-space-4 expanded:top-16 ${desktopOnly ? 'expanded:flex' : 'medium:flex'} ${collapsed ? 'medium:w-16' : 'medium:w-64'} expanded:w-64 ${surface}`}
    >
      {onToggle ? (
        <button
          aria-expanded={!collapsed}
          aria-label={translate(
            collapsed ? 'Expand navigation' : 'Collapse navigation',
          )}
          className={`mx-space-2 mb-space-3 flex min-h-12 items-center justify-center rounded-md text-body-strong focus-visible:outline-2 focus-visible:outline-focus expanded:hidden ${dark ? 'hover:bg-surface/10' : 'hover:bg-surface-sunken'}`}
          onClick={onToggle}
          type="button"
        >
          {collapsed ? (
            <RiSidebarUnfoldLine aria-hidden="true" className="size-5" />
          ) : (
            <RiSidebarFoldLine aria-hidden="true" className="size-5" />
          )}
          <span
            className={
              collapsed ? 'sr-only expanded:not-sr-only' : 'ml-space-2'
            }
          >
            {translate(collapsed ? 'Expand' : 'Collapse')}
          </span>
        </button>
      ) : null}
      <nav
        className="flex-1 overflow-y-auto px-space-2 pb-space-4"
        aria-label={translate('Sections')}
      >
        {sections.map((section, index) => {
          const sectionItems = items.filter((item) => item.section === section);
          const sectionHref = sectionItems[0]?.sectionHref;
          const active = section === activeSection || pathname === sectionHref;
          const open = !closedSections.includes(section);
          const contentId = `${navigationId}-section-${index}`;
          return (
            <div className="mb-space-4" key={section}>
              <div
                className={`relative flex items-center gap-space-2 rounded-md text-micro font-semibold uppercase tracking-wide ${active ? (dark ? 'bg-surface/10 text-dev-label' : developerAccent ? 'bg-accent-teal-tint text-accent-teal' : 'bg-brand-tint text-brand') : dark ? 'text-dev-label' : developerAccent ? 'text-accent-teal' : 'text-ink-muted'} ${collapsed ? 'medium:hidden expanded:flex' : ''}`}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-1 left-0 top-1 w-[3px] rounded-r ${dark ? 'bg-dev-label' : developerAccent ? 'bg-accent-teal' : 'bg-brand'}`}
                  />
                ) : null}
                <h2 className="min-w-0 flex-1">
                  {sectionHref ? (
                    <Link
                      aria-current={active ? 'location' : undefined}
                      className="flex min-h-12 items-center rounded-md px-space-3 py-space-2 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-focus"
                      href={sectionHref}
                    >
                      {section}
                    </Link>
                  ) : (
                    <span className="flex min-h-12 items-center px-space-3 py-space-2">
                      {section}
                      {active ? (
                        <span className="sr-only">
                          {' '}
                          {translate('Current page group')}
                        </span>
                      ) : null}
                    </span>
                  )}
                </h2>
                <button
                  aria-controls={contentId}
                  aria-expanded={open}
                  aria-label={translate(
                    open ? 'Collapse {section}' : 'Expand {section}',
                    { section },
                  )}
                  className={`flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-md outline-none focus-visible:outline-2 focus-visible:outline-focus ${dark ? 'hover:bg-surface/10' : 'hover:bg-surface-sunken'}`}
                  onClick={() =>
                    setClosedSections((closed) =>
                      open
                        ? [...closed, section]
                        : closed.filter((value) => value !== section),
                    )
                  }
                  type="button"
                >
                  <RiArrowDownSLine
                    aria-hidden="true"
                    className={`size-6 transition-transform duration-motion-fast motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
              <ul
                className={`gap-space-1 ${open ? 'grid' : collapsed ? 'hidden medium:grid expanded:hidden' : 'hidden'}`}
                id={contentId}
              >
                {sectionItems.map((item) => {
                  const active = isActivePath(pathname, item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        aria-current={active ? 'page' : undefined}
                        className={`relative flex min-h-12 items-center gap-space-3 rounded-md px-space-3 text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus ${collapsed ? 'medium:justify-center medium:px-space-2 expanded:justify-start expanded:px-space-3' : ''} ${active ? (dark ? 'bg-surface/10 text-dev-label' : developerAccent ? 'bg-accent-teal-tint text-accent-teal' : 'bg-brand-tint text-brand') : dark ? 'hover:bg-surface/10' : 'hover:bg-surface-sunken'}`}
                        href={item.href}
                        title={collapsed ? item.label : undefined}
                      >
                        {active && !dark ? (
                          <span
                            aria-hidden="true"
                            className={`absolute bottom-1 left-0 top-1 w-[3px] rounded-r ${developerAccent ? 'bg-accent-teal' : 'bg-brand'}`}
                          />
                        ) : null}
                        <NavigationIcon item={item} />
                        <span
                          className={
                            collapsed
                              ? 'medium:sr-only expanded:not-sr-only'
                              : ''
                          }
                        >
                          {item.label}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}

export function BottomNavigation({
  items,
  onOpenCreate,
  onOpenMore,
  pathname,
  moreOpen,
  translate,
}: {
  items: readonly ShellNavigationItem[];
  onOpenCreate: () => void;
  onOpenMore: () => void;
  pathname: string;
  moreOpen: boolean;
  translate: Translate;
}) {
  const hasMore = true;
  const columnCount = items.length + 2;
  const moreActive = !items.some((item) => isActivePath(pathname, item.href));

  return (
    <nav
      aria-label={translate('Primary navigation')}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-rule bg-surface/90 pb-space-1 shadow-float backdrop-blur-xl medium:pb-space-2 expanded:hidden"
    >
      <ul
        className="mx-auto grid max-w-content-default"
        style={{
          gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
        }}
      >
        {items.map((item) => {
          const active = isActivePath(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-space-1 px-space-1 text-micro focus-visible:outline-2 focus-visible:outline-focus ${active ? 'font-semibold text-brand' : 'text-ink-muted'}`}
                href={item.href}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-4 top-0 h-[3px] rounded-b bg-brand"
                  />
                ) : null}
                <NavigationIcon item={item} />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
        {hasMore ? (
          <li>
            <button
              aria-haspopup="dialog"
              aria-label={translate('New')}
              className="flex min-h-14 w-full flex-col items-center justify-center gap-space-1 px-space-1 text-micro font-semibold text-brand focus-visible:outline-2 focus-visible:outline-focus"
              onClick={onOpenCreate}
              type="button"
            >
              <span
                aria-hidden="true"
                className="flex size-8 items-center justify-center rounded-full bg-brand text-body-strong text-on-brand"
              >
                <RiAddLine aria-hidden="true" className="size-5" />
              </span>
              <span>{translate('New')}</span>
            </button>
          </li>
        ) : null}
        {hasMore ? (
          <li>
            <button
              aria-expanded={moreOpen}
              aria-haspopup="dialog"
              aria-label={translate(
                moreActive ? 'More, current section' : 'More',
              )}
              className={`relative flex min-h-14 w-full flex-col items-center justify-center gap-space-1 px-space-1 text-micro focus-visible:outline-2 focus-visible:outline-focus ${moreActive ? 'font-semibold text-brand' : 'text-ink-muted'}`}
              onClick={onOpenMore}
              type="button"
            >
              {moreActive ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-4 top-0 h-[3px] rounded-b bg-brand"
                />
              ) : null}
              <RiMoreLine aria-hidden="true" className="size-6" />
              <span>{translate('More')}</span>
            </button>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

export function MoreMenu({
  activeSocietyId,
  canUseSupport = false,
  dark = false,
  footer,
  items,
  onSocietyChange,
  switchSociety: switchSocietyServer,
  switchPlace: switchPlaceServer,
  onOpenChange,
  open,
  places = [],
  societies = [],
  showAccountActions = true,
  title = 'More',
  translate,
}: {
  activeSocietyId?: string;
  canUseSupport?: boolean;
  dark?: boolean;
  footer?: ReactNode;
  items: readonly ShellNavigationItem[];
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
  onOpenChange: (open: boolean) => void;
  open: boolean;
  places?: readonly PlaceOption[];
  societies?: readonly SocietyOption[];
  showAccountActions?: boolean;
  title?: string;
  translate: Translate;
}) {
  const router = useRouter();
  const [switchError, setSwitchError] = useState('');
  const switchPlace = async (place: PlaceOption) => {
    window.localStorage.setItem(
      `homeish:last-place:${place.societyId}`,
      place.href,
    );
    window.sessionStorage.setItem(
      'homeish:place-announcement',
      translate('Now viewing {place}', {
        place: `${place.label} at ${place.societyName}`,
      }),
    );
    if (switchPlaceServer) {
      const result = await switchPlaceServer({
        societyId: place.societyId,
        ...(place.unitId !== undefined
          ? { unitId: place.unitId, allFlats: place.allFlats ?? false }
          : {}),
      });
      if (!result.ok) {
        setSwitchError(result.message ?? translate('Society change failed.'));
        return;
      }
    } else if (place.societyId !== activeSocietyId) {
      onSocietyChange?.(place.societyId);
      if (!switchSocietyServer) {
        setSwitchError(translate('Society switching is unavailable.'));
        return;
      }
      const result = await switchSocietyServer(place.societyId);
      if (!result.ok) {
        setSwitchError(result.message ?? translate('Society change failed.'));
        return;
      }
    }
    if (place.societyId === activeSocietyId) {
      onOpenChange(false);
      router.refresh();
      router.push(place.href);
      return;
    }
    window.location.assign(place.href);
  };
  const menuItemStyle = dark
    ? 'border-dev-label/30 hover:bg-surface/10'
    : 'border-rule hover:bg-surface-sunken';

  return (
    <Dialog
      className={`!inset-0 !h-dvh !max-h-none !w-full !max-w-none !translate-x-0 !translate-y-0 !rounded-none ${dark ? '!border-dev-label/30 !bg-dev-bar !text-surface' : ''}`}
      description={
        showAccountActions
          ? translate('Additional destinations and account actions.')
          : translate('Developer tools and platform destinations.')
      }
      id="shell-more-menu"
      onOpenChange={onOpenChange}
      open={open}
      title={title}
    >
      <ul className="grid gap-space-5">
        {places.length > 1 ? (
          <li className="grid gap-space-2">
            <h3 className="px-space-1 text-micro font-semibold uppercase tracking-wide text-ink-muted">
              {translate('Place')}
            </h3>
            {societies.flatMap((society) =>
              places
                .filter((place) => place.societyId === society.id)
                .map((place) => (
                  <button
                    className={`flex min-h-14 items-center justify-between rounded-md border px-space-4 text-left text-body-strong ${menuItemStyle}`}
                    key={`${place.societyId}-${place.unitId ?? (place.allFlats ? 'all' : place.href)}`}
                    onClick={() => void switchPlace(place)}
                    type="button"
                  >
                    <span className="grid gap-space-1">
                      <span>{translate(place.label)}</span>
                      <span className="text-caption font-normal text-ink-muted">
                        {society.name}
                      </span>
                    </span>
                    <span aria-hidden="true">›</span>
                  </button>
                )),
            )}
          </li>
        ) : null}
        {switchError ? (
          <li className="text-caption text-danger" role="alert">
            {switchError}
          </li>
        ) : null}
        {[...new Set(items.map((item) => item.section))].map((section) => (
          <li className="grid gap-space-2" key={section}>
            <h3 className="px-space-1 text-micro font-semibold uppercase tracking-wide text-ink-muted">
              {section}
            </h3>
            <ul className="grid gap-space-2">
              {items
                .filter((item) => item.section === section)
                .map((item) => (
                  <li key={item.href}>
                    <Link
                      className={`flex min-h-14 items-center gap-space-3 rounded-md border px-space-4 text-body-strong focus-visible:outline-2 focus-visible:outline-focus ${menuItemStyle}`}
                      href={item.href}
                      onClick={() => onOpenChange(false)}
                    >
                      <NavigationIcon item={item} />
                      {item.label}
                    </Link>
                  </li>
                ))}
            </ul>
          </li>
        ))}
        {showAccountActions ? (
          <>
            {canUseSupport ? (
              <li>
                <Link
                  className={`flex min-h-14 items-center rounded-md border px-space-4 text-body-strong focus-visible:outline-2 focus-visible:outline-focus ${menuItemStyle}`}
                  href="/support/tickets"
                  onClick={() => onOpenChange(false)}
                >
                  {translate('My support tickets')}
                </Link>
              </li>
            ) : null}
            <li>
              <Link
                className={`flex min-h-14 items-center rounded-md border px-space-4 text-body-strong focus-visible:outline-2 focus-visible:outline-focus ${menuItemStyle}`}
                href="/profile"
                onClick={() => onOpenChange(false)}
              >
                {translate('Profile and Settings')}
              </Link>
            </li>
            <li>
              <SignOutButton
                className={`flex min-h-14 w-full items-center rounded-md border px-space-4 text-left text-body-strong focus-visible:outline-2 focus-visible:outline-focus ${menuItemStyle}`}
                label={translate('Sign Out')}
                onSignedOut={() => onOpenChange(false)}
              />
            </li>
          </>
        ) : null}
        {footer ? <li>{footer}</li> : null}
      </ul>
    </Dialog>
  );
}
