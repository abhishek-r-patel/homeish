// Shared Supabase auth cookie options so every client marks session cookies Secure outside local development.
import type { CookieOptionsWithName } from '@supabase/ssr';
import { publicEnvironment } from '../config/public-env';

export function supabaseAuthCookieOptions(): CookieOptionsWithName {
  return {
    path: '/',
    sameSite: 'lax',
    secure: publicEnvironment.NEXT_PUBLIC_APP_ENV !== 'local',
  };
}
