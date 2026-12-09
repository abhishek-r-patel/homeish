// Responsive role shells and navigation for resident, staff, guard and developer routes.
'use client';

import {
  RiArrowDownSLine,
  RiArrowLeftLine,
  RiMenuLine,
  RiUserLine,
} from '@remixicon/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import type { ServerActionResult } from '../core/actions/server-action';
import type { WorkspaceSearchResult } from '../core/home/workspace-discovery';
import type { SocietyRole } from '../core/permissions';
import { SignOutButton } from './auth/sign-out-button';
import {
  WorkspaceTools,
  type WorkspaceQuickAction,
} from './home/workspace-tools';
import { NotificationBell } from './notifications/notification-bell';
import { Brand } from './ui/brand';

import {
  Breadcrumbs,
  getShellPathSegments,
  translateRouteLabel,
  type PlaceOption,
  type SocietyOption,
  type Translate,
} from './app-shells';

export function TopBar({
  activeSocietyId,
  dark = false,
  homeHref,
  menuLabel,
  menuOpen = false,
  onOpenMenu,
  onSocietyChange,
  switchSociety: switchSocietyServer,
  switchPlace: switchPlaceServer,
  pathname,
  places = [],
  quickActions = [],
  workspaceSearchAction,
  role,
  translate,
  societies = [],
  unreadNotifications = 0,
  createOpen,
  developerAccent = false,
  onCreateOpenChange,
}: {
  activeSocietyId?: string;
  dark?: boolean;
  homeHref: string;
  menuLabel?: string;
  menuOpen?: boolean;
  onOpenMenu?: () => void;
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
  pathname: string;
  places?: readonly PlaceOption[];
  role: SocietyRole | 'developer';
  translate: Translate;
  societies?: readonly SocietyOption[];
  quickActions?: readonly WorkspaceQuickAction[];
  workspaceSearchAction?: (
    input: unknown,
  ) => Promise<ServerActionResult<WorkspaceSearchResult>>;
  unreadNotifications?: number;
  createOpen?: boolean;
  developerAccent?: boolean;
  onCreateOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const [switchError, setSwitchError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [switchingSociety, startSocietySwitch] = useTransition();
  const segments = getShellPathSegments(pathname);
  const pageTitle = translateRouteLabel(segments.at(-1) ?? 'home', translate);
  const backHref =
    segments.length > 1 ? `/${segments.slice(0, -1).join('/')}` : homeHref;
  const barColor = dark
    ? 'border-dev-label/30 bg-dev-bar text-surface'
    : developerAccent
      ? 'border-t-4 border-t-accent-teal border-b-rule bg-surface/90 text-ink shadow-card backdrop-blur-xl'
      : 'border-rule bg-surface/90 text-ink shadow-card backdrop-blur-xl';
  const menuColor = dark
    ? 'text-dev-label hover:bg-surface/10'
    : developerAccent
      ? 'text-accent-teal hover:bg-accent-teal-tint'
      : 'text-brand hover:bg-brand-tint';
  const activeSociety = societies.find(
    (society) => society.id === activeSocietyId,
  );
  const activePlace =
    places.find(
      (place) =>
        place.societyId === activeSocietyId &&
        (pathname === place.href || pathname.startsWith(`${place.href}/`)) &&
        (place.active || place.href !== '/home'),
    )?.label ?? (role === 'resident' ? 'My Home' : 'Work');
  useEffect(() => {
    const message = window.sessionStorage.getItem('homeish:place-announcement');
    if (message) {
      queueMicrotask(() => setAnnouncement(message));
      window.sessionStorage.removeItem('homeish:place-announcement');
    }
    const place = places.find(
      (candidate) =>
        candidate.societyId === activeSocietyId &&
        (pathname === candidate.href ||
          pathname.startsWith(`${candidate.href}/`)),
    );
    if (place) {
      window.localStorage.setItem(
        `homeish:last-place:${place.societyId}`,
        place.href,
      );
    }
  }, [activeSocietyId, pathname, places]);
  const switchPlace = (place: PlaceOption) => {
    setSwitchError('');
    startSocietySwitch(async () => {
      const message = translate('Now viewing {place}', {
        place: `${place.label} at ${place.societyName}`,
      });
      window.sessionStorage.setItem('homeish:place-announcement', message);
      window.localStorage.setItem(
        `homeish:last-place:${place.societyId}`,
        place.href,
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
        setAnnouncement(message);
        router.refresh();
        router.push(place.href);
        return;
      }
      window.location.assign(place.href);
    });
  };

  return (
    <header className={`sticky top-0 z-20 border-b ${barColor}`}>
      <div className="mx-auto flex min-h-14 max-w-content-wide items-center gap-space-3 px-space-4 expanded:min-h-16 expanded:px-space-5">
        {onOpenMenu && menuLabel ? (
          <button
            aria-label={menuLabel}
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-md px-space-3 text-body-strong focus-visible:outline-2 focus-visible:outline-focus ${menuLabel ? 'medium:hidden' : ''} ${menuColor}`}
            onClick={onOpenMenu}
            type="button"
          >
            <RiMenuLine aria-hidden="true" className="size-6" />
            <span className="sr-only">{menuLabel}</span>
          </button>
        ) : segments.length > 1 ? (
          <Link
            aria-label={translate('Back to {label}', {
              label: translateRouteLabel(segments.at(-2) ?? '', translate),
            })}
            className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-md text-title focus-visible:outline-2 focus-visible:outline-focus ${menuColor}`}
            href={backHref}
          >
            <RiArrowLeftLine aria-hidden="true" className="size-6" />
          </Link>
        ) : (
          <Link
            aria-label={translate('Homeish home')}
            className={`text-heading font-semibold ${dark ? 'text-dev-label' : 'text-brand'} ${role === 'developer' ? '' : 'expanded:hidden'}`}
            href={homeHref}
          >
            Homeish
          </Link>
        )}
        {role === 'developer' ? null : (
          <Link
            className="hidden shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-focus expanded:inline-flex"
            href={homeHref}
          >
            <Brand size="compact" subtitle={activeSociety?.name} />
          </Link>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-space-2">
            <p className="truncate text-body-strong expanded:hidden">
              {pageTitle}
            </p>
            {role === 'developer' ? (
              <>
                <p className="hidden truncate text-body-strong expanded:block">
                  Platform
                </p>
                <span className="rounded-full bg-accent-teal-tint px-space-2 py-space-1 text-micro font-semibold text-accent-teal">
                  Developer Console
                </span>
              </>
            ) : null}
          </div>
          {role === 'admin' ||
          role === 'committee' ||
          role === 'hk_supervisor' ||
          role === 'developer' ? (
            <Breadcrumbs pathname={pathname} translate={translate} />
          ) : null}
        </div>

        {role !== 'developer' && places.length > 1 ? (
          <details className="relative hidden expanded:block">
            <summary
              aria-label={translate('Choose place: {place}', {
                place: `${activePlace}${activeSociety ? ` · ${activeSociety.name}` : ''}`,
              })}
              className="flex min-h-12 max-w-64 cursor-pointer list-none items-center gap-space-2 rounded-md border border-rule-strong bg-surface px-space-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-focus"
            >
              <span className="truncate">
                {activePlace}
                {activeSociety ? ` · ${activeSociety.name}` : ''}
              </span>
              <RiArrowDownSLine aria-hidden="true" className="size-4" />
            </summary>
            <div className="absolute right-0 top-full z-30 mt-space-2 grid min-w-72 gap-space-4 rounded-md border border-rule bg-surface p-space-4 text-ink shadow-overlay">
              {societies.map((society) => {
                const societyPlaces = places.filter(
                  (place) => place.societyId === society.id,
                );
                if (!societyPlaces.length) return null;
                return (
                  <div className="grid gap-space-2" key={society.id}>
                    <p className="text-micro font-semibold uppercase tracking-wide text-ink-muted">
                      {society.name}
                    </p>
                    {societyPlaces.map((place) => (
                      <button
                        className="min-h-12 rounded-sm px-space-3 py-space-2 text-left text-body hover:bg-brand-tint"
                        disabled={switchingSociety}
                        key={`${place.societyId}-${place.unitId ?? (place.allFlats ? 'all' : place.href)}`}
                        onClick={() => switchPlace(place)}
                        type="button"
                      >
                        {translate(place.label)}
                      </button>
                    ))}
                  </div>
                );
              })}
              {switchError ? (
                <p className="text-caption text-danger" role="alert">
                  {switchError}
                </p>
              ) : null}
            </div>
          </details>
        ) : null}
        <span aria-live="polite" className="sr-only">
          {announcement}
        </span>

        {role !== 'developer' ? (
          <WorkspaceTools
            createOpen={createOpen ?? false}
            onCreateOpenChange={onCreateOpenChange ?? (() => {})}
            quickActions={quickActions}
            quickJumpEnabled={role === 'admin' || role === 'committee'}
            searchAction={workspaceSearchAction}
          />
        ) : null}

        <NotificationBell
          dark={dark}
          initialUnreadCount={unreadNotifications}
        />

        <details className="relative">
          <summary
            aria-label={translate('Account')}
            className={`flex min-h-12 cursor-pointer list-none items-center gap-space-2 rounded-md px-space-3 text-body-strong focus-visible:outline-2 focus-visible:outline-focus ${menuColor}`}
          >
            <span
              aria-hidden="true"
              className={`flex size-8 items-center justify-center rounded-full ${developerAccent ? 'bg-accent-teal-tint text-accent-teal' : 'bg-neutral-tint text-ink'}`}
            >
              <RiUserLine aria-hidden="true" className="size-5" />
            </span>
            <span className="hidden medium:inline">{translate('Account')}</span>
          </summary>
          <div
            className={`absolute right-0 top-full z-30 mt-space-2 grid min-w-48 gap-space-1 rounded-md border p-space-2 shadow-overlay ${dark ? 'border-dev-label/30 bg-dev-bar text-surface' : 'border-rule bg-surface text-ink'}`}
          >
            <Link
              className={`flex min-h-12 items-center rounded-sm px-space-3 py-space-2 ${dark ? 'hover:bg-surface/10' : 'hover:bg-brand-tint'}`}
              href="/profile"
            >
              {translate('Profile')}
            </Link>
            {role !== 'developer' && role !== 'guard' ? (
              <Link
                className={`flex min-h-12 items-center rounded-sm px-space-3 py-space-2 ${dark ? 'hover:bg-surface/10' : 'hover:bg-brand-tint'}`}
                href="/support/tickets"
              >
                {translate('My support tickets')}
              </Link>
            ) : null}
            {role === 'admin' || role === 'committee' ? (
              <Link
                className={`flex min-h-12 items-center rounded-sm px-space-3 py-space-2 ${dark ? 'hover:bg-surface/10' : 'hover:bg-brand-tint'}`}
                href="/admin/whats-new"
              >
                {translate("What's New")}
              </Link>
            ) : null}
            <SignOutButton
              className={`flex min-h-12 w-full items-center rounded-sm px-space-3 py-space-2 text-left ${dark ? 'hover:bg-surface/10' : 'hover:bg-brand-tint'}`}
              label={translate('Sign Out')}
              signInHref={role === 'developer' ? '/developer/login' : '/login'}
            />
          </div>
        </details>
      </div>
    </header>
  );
}
