// Reuse the cookie-backed Supabase client in notification browser components.
'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../db/database.types';
import { supabaseAuthCookieOptions } from '../db/auth-cookie-options';
import { publicEnvironment } from '../config/public-env';

let client: SupabaseClient<Database> | undefined;

export function createNotificationBrowserClient() {
  client ??= createBrowserClient<Database>(
    publicEnvironment.NEXT_PUBLIC_SUPABASE_URL,
    publicEnvironment.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookieOptions: supabaseAuthCookieOptions(),
    },
  );
  return client;
}
