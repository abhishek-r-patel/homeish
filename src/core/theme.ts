// Resolve and apply the device-local Homeish colour preference.
export const THEME_COOKIE = 'homeish-theme';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = Exclude<ThemePreference, 'system'>;

export function isThemePreference(
  value: string | null | undefined,
): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function isGateSurface(pathname: string) {
  return (
    pathname === '/guard' ||
    pathname.startsWith('/guard/') ||
    pathname === '/housekeeping' ||
    pathname.startsWith('/housekeeping/')
  );
}

export function readThemeCookie(cookie: string): ThemePreference {
  const match = cookie
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${THEME_COOKIE}=`));
  const value = match
    ? decodeURIComponent(match.slice(THEME_COOKIE.length + 1))
    : null;
  return isThemePreference(value) ? value : 'system';
}

export function resolveTheme(
  preference: ThemePreference,
  systemDark: boolean,
  pathname: string,
): ResolvedTheme {
  if (preference === 'light' || preference === 'dark') return preference;
  return !isGateSurface(pathname) && systemDark ? 'dark' : 'light';
}

export const THEME_BOOTSTRAP_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);var p=m?decodeURIComponent(m[1]):"system";if(p!=="light"&&p!=="dark"&&p!=="system")p="system";var g=/^\\/(guard|housekeeping)(\\/|$)/.test(location.pathname);var s=matchMedia("(prefers-color-scheme: dark)").matches;var t=p==="system"?(g?"light":s?"dark":"light"):p;document.documentElement.dataset.theme=t;document.documentElement.dataset.themePreference=p}catch(e){document.documentElement.dataset.theme="light";document.documentElement.dataset.themePreference="system"}})()`;
