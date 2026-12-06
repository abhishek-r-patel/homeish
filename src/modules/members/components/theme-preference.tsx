// Let a signed-in person choose the colour theme stored on this device.
'use client';

import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useLanguage } from '@/components/language-provider';
import {
  THEME_CHANGE_EVENT,
  applyThemePreference,
} from '@/components/theme-controller';
import {
  isThemePreference,
  readThemeCookie,
  THEME_COOKIE,
  type ThemePreference,
} from '@/core/theme';

export function ThemePreferenceControl() {
  const { locale, translate } = useLanguage();
  const [preference, setPreference] = useState<ThemePreference>('system');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        setPreference(readThemeCookie(document.cookie));
      } catch {
        setMessage(
          'This browser cannot save the theme choice. Check its storage setting.',
        );
      }
    });
  }, []);

  function change(event: ChangeEvent<HTMLSelectElement>) {
    const next = event.target.value;
    if (!isThemePreference(next)) return;
    try {
      document.cookie = `${THEME_COOKIE}=${encodeURIComponent(next)}; Path=/; Max-Age=31536000; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}`;
      if (readThemeCookie(document.cookie) !== next) {
        throw new Error('The theme cookie was not saved.');
      }
      setPreference(next);
      applyThemePreference(next);
      window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
      setMessage('Theme changed for this device.');
    } catch {
      setMessage(
        'This browser cannot save the theme choice. Check its storage setting.',
      );
    }
  }

  return (
    <div className="grid gap-space-2" lang={locale}>
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor="theme-preference"
      >
        {translate('Colour Theme')}
        <select
          className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          id="theme-preference"
          onChange={change}
          value={preference}
        >
          <option value="light">{translate('Light')}</option>
          <option value="dark">{translate('Dark')}</option>
          <option value="system">{translate('Same as My Phone')}</option>
        </select>
      </label>
      <p className="text-caption text-ink-muted">
        {translate(
          'Saved on this device. It does not change your Homeish account or any other device.',
        )}
      </p>
      {message ? (
        <p aria-live="polite" className="text-caption" role="status">
          {translate(message)}
        </p>
      ) : null}
    </div>
  );
}
