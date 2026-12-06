// Resolve and establish one-time sessions for the host-locked synthetic demo.
import 'server-only';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { AppError, createRequestId } from '../errors';
import { ACTIVE_SOCIETY_COOKIE } from '../db/server-client';
import { createUserSupabaseClient } from '../db/server-client';
import { serverEnvironment } from '../config/server-env';
import { resolveSiteSurface } from '../config/host-routing';
import {
  createDemoMagicToken,
  resolveDemoTryAsAccount,
} from '../privileged/demo';
import { clearLocalAuthSession } from '../auth';
import { enforceRateLimit } from '../rate-limit';
import { clientIpFromHeaders } from '../request/client-ip';

export const demoRoleSchema = z.enum([
  'admin',
  'committee',
  'resident_owner',
  'tenant',
  'guard',
  'housekeeping_supervisor',
]);
export const demoSocietySchema = z.enum(['green-meadows', 'gulmohar']);

const accountSchema = z.object({
  destination: z.string().startsWith('/'),
  email: z.string().email(),
  societyId: z.string().uuid(),
  userId: z.string().uuid(),
});

const DEMO_EMAIL_SUFFIX = '@demo.homeish.invalid';

export type DemoRole = z.infer<typeof demoRoleSchema>;
export type DemoSociety = z.infer<typeof demoSocietySchema>;

export async function tryAsDemoRole(
  input: unknown,
  requestId = createRequestId(),
) {
  const parsed = z
    .object({
      role: demoRoleSchema,
      society: demoSocietySchema,
    })
    .safeParse(input);
  if (!parsed.success) {
    throw new AppError('VALIDATION_FAILED', {
      fieldErrors: { form: 'Choose a demo society and role.' },
    });
  }

  const requestHeaders = await headers();
  if (
    resolveSiteSurface(
      requestHeaders.get('host'),
      serverEnvironment.routing,
    ) !== 'demo'
  ) {
    throw new AppError('NOT_FOUND');
  }
  await enforceRateLimit(
    'demoTryAsIp',
    clientIpFromHeaders(requestHeaders),
    requestId,
  );

  const accountValue = await resolveDemoTryAsAccount({
    requestTrace: requestId,
    role: parsed.data.role,
    societySlug: parsed.data.society,
  });
  const account = accountSchema.safeParse(accountValue);
  if (!account.success || !account.data.email.endsWith(DEMO_EMAIL_SUFFIX)) {
    throw new Error('Demo account resolution returned an invalid account.');
  }

  const token = await createDemoMagicToken(account.data.email);

  const { client } = await createUserSupabaseClient();
  let sessionEstablished = false;
  try {
    const { data, error } = await client.auth.verifyOtp({
      token_hash: token,
      type: 'magiclink',
    });
    if (error || !data.session || !data.user) {
      throw new Error('Could not establish the demo session.', {
        cause: error ?? undefined,
      });
    }
    sessionEstablished = true;
    if (data.user.id !== account.data.userId) {
      throw new Error('The demo sign-in token resolved to another account.');
    }
    (await cookies()).set(ACTIVE_SOCIETY_COOKIE, account.data.societyId, {
      httpOnly: true,
      maxAge: 30 * 24 * 60 * 60,
      path: '/',
      sameSite: 'lax',
      secure: serverEnvironment.public.NEXT_PUBLIC_APP_ENV !== 'local',
    });
    return account.data.destination;
  } catch (error) {
    if (sessionEstablished) await clearLocalAuthSession(client);
    throw error;
  }
}
