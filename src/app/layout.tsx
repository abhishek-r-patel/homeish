// Root document, metadata and global styles for all route groups.
import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import type { ReactNode } from 'react';
import { cookies, headers } from 'next/headers';
import '@fontsource-variable/nunito';
import '@fontsource-variable/quicksand';
import { createRequestId } from '@/core/errors';
import { logUnexpectedError } from '@/core/logging/error-logger';
import { getSavedFontPreference } from '@/modules/members/server/operations';
import { publicEnvironment } from '@/core/config/public-env';
import { HomeishWebAnalytics } from '@/modules/analytics/components/web';
import { ThemeController } from '@/components/theme-controller';
import { RouteEntrance } from '@/components/ui/page-entrance';
import { NONCE_HEADER } from '@/core/security/headers';
import {
  isThemePreference,
  THEME_BOOTSTRAP_SCRIPT,
  THEME_COOKIE,
} from '@/core/theme';
import '../styles/globals.css';

export const metadata: Metadata = {
  title: 'Homeish',
};

// The font preference is cosmetic: failing to load it (for example while
// Supabase is unreachable) must not replace every page with the bare fallback.
async function loadFontPreference() {
  try {
    return await getSavedFontPreference();
  } catch (error) {
    // Next.js signals dynamic rendering and redirects by throwing; never swallow those.
    unstable_rethrow(error);
    void logUnexpectedError(error, {
      requestId: createRequestId(),
      route: 'root-layout',
      source: 'server',
      severity: 'warning',
    });
    return null;
  }
}

export default async function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const fontPreference = await loadFontPreference();
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;
  const savedTheme = (await cookies()).get(THEME_COOKIE)?.value;
  const themePreference = isThemePreference(savedTheme) ? savedTheme : 'system';
  return (
    <html
      data-font-preference={fontPreference ?? undefined}
      data-theme={themePreference === 'dark' ? 'dark' : 'light'}
      data-theme-preference={themePreference}
      lang="en"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }}
          nonce={nonce}
        />
      </head>
      <body>
        <ThemeController />
        <RouteEntrance>{children}</RouteEntrance>
        <HomeishWebAnalytics
          enabled={publicEnvironment.NEXT_PUBLIC_APP_ENV === 'staging'}
        />
      </body>
    </html>
  );
}
