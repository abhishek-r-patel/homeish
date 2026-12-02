// Keep the resolved theme in sync with the phone and device-local preference.
'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import {
  readThemeCookie,
  resolveTheme,
  type ThemePreference,
} from '@/core/theme';

export const THEME_CHANGE_EVENT = 'homeish-theme-change';

function readPreference(): ThemePreference {
  return readThemeCookie(document.cookie);
}

export function applyThemePreference(
  preference: ThemePreference,
  pathname = window.location.pathname,
) {
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = resolveTheme(
    preference,
    systemDark,
    pathname,
  );
  document.documentElement.dataset.themePreference = preference;
}

export function ThemeController() {
  const pathname = usePathname();

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applySaved = () => {
      try {
        applyThemePreference(readPreference(), pathname);
      } catch {
        applyThemePreference('system', pathname);
      }
    };
    applySaved();
    media.addEventListener('change', applySaved);
    window.addEventListener('focus', applySaved);
    window.addEventListener(THEME_CHANGE_EVENT, applySaved);
    return () => {
      media.removeEventListener('change', applySaved);
      window.removeEventListener('focus', applySaved);
      window.removeEventListener(THEME_CHANGE_EVENT, applySaved);
    };
  }, [pathname]);

  return null;
}
