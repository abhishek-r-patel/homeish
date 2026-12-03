// Keep the public marketing theme and its matching screenshots on one device.
'use client';

import Image, { type StaticImageData } from 'next/image';
import { RiMoonLine, RiSunLine } from '@remixicon/react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  applyThemePreference,
  THEME_CHANGE_EVENT,
} from '@/components/theme-controller';
import {
  readThemeCookie,
  THEME_COOKIE,
  type ResolvedTheme,
} from '@/core/theme';

function useResolvedTheme(initialTheme: ResolvedTheme) {
  const [theme, setTheme] = useState(initialTheme);

  useEffect(() => {
    const read = () =>
      document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    const sync = () => queueMicrotask(() => setTheme(read()));
    const observer = new MutationObserver(sync);

    observer.observe(document.documentElement, {
      attributeFilter: ['data-theme'],
      attributes: true,
    });
    sync();
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    return () => {
      observer.disconnect();
      window.removeEventListener(THEME_CHANGE_EVENT, sync);
    };
  }, []);

  return theme;
}

export function MarketingThemeSwitch({
  initialTheme = 'light',
}: {
  initialTheme?: ResolvedTheme;
}) {
  const theme = useResolvedTheme(initialTheme);
  const [message, setMessage] = useState<string | null>(null);
  const nextTheme: ResolvedTheme = theme === 'dark' ? 'light' : 'dark';
  const label = `Switch to ${nextTheme} theme`;

  function changeTheme() {
    try {
      document.cookie = `${THEME_COOKIE}=${nextTheme}; Path=/; Max-Age=31536000; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}`;
      if (readThemeCookie(document.cookie) !== nextTheme) {
        throw new Error('The theme cookie was not saved.');
      }
      applyThemePreference(nextTheme);
      window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
      setMessage(`${nextTheme === 'dark' ? 'Dark' : 'Light'} theme selected.`);
    } catch {
      setMessage(
        'This browser cannot save the theme choice. Check its storage setting.',
      );
    }
  }

  return (
    <div className="relative grid justify-items-end">
      <Button
        aria-label={label}
        className="w-12 min-w-12"
        iconOnly
        leadingIcon={
          nextTheme === 'dark' ? (
            <RiMoonLine aria-hidden="true" className="size-5" />
          ) : (
            <RiSunLine aria-hidden="true" className="size-5" />
          )
        }
        onClick={changeTheme}
        variant="secondary"
      />
      {message ? (
        <span
          className="mt-space-2 max-w-44 text-right text-caption text-ink-muted"
          role="status"
        >
          {message}
        </span>
      ) : null}
    </div>
  );
}

export function MarketingPreviewImage({
  alt,
  className = '',
  dark,
  eager = false,
  light,
  initialTheme = 'light',
  sizes,
}: {
  alt: string;
  className?: string;
  dark: StaticImageData;
  eager?: boolean;
  light: StaticImageData;
  initialTheme?: ResolvedTheme;
  sizes: string;
}) {
  const theme = useResolvedTheme(initialTheme);
  return (
    <Image
      alt={alt}
      className={`h-auto w-full ${className}`}
      data-preview-theme={theme}
      loading={eager ? 'eager' : 'lazy'}
      sizes={sizes}
      src={theme === 'dark' ? dark : light}
    />
  );
}
