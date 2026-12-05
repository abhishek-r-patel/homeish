// Developer route boundary with its isolated dark shell.
import { DeveloperShell } from '@/components/shell-views';
import { resolveSiteSurface } from '@/core/config/host-routing';
import { serverEnvironment } from '@/core/config/server-env';
import { AppError, createRequestId } from '@/core/errors';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { RouteLoading } from '@/components/ui/feedback';
import { Suspense, type ReactNode } from 'react';

export default function DeveloperLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <DeveloperLayoutContent>{children}</DeveloperLayoutContent>
    </Suspense>
  );
}

async function DeveloperLayoutContent({
  children,
}: Readonly<{ children: ReactNode }>) {
  let context;
  try {
    context = await buildRequestContext(createRequestId());
  } catch (error) {
    if (
      error instanceof AppError &&
      (error.code === 'UNAUTHENTICATED' ||
        error.code === 'SESSION_EXPIRED' ||
        error.code === 'MFA_REQUIRED')
    ) {
      redirect('/developer/login');
    }
    throw error;
  }
  if (!context.isDeveloper || !context.mfaVerified) {
    redirect('/developer/login');
  }
  const isDemo =
    resolveSiteSurface(
      (await headers()).get('host'),
      serverEnvironment.routing,
    ) === 'demo';
  return <DeveloperShell isDemo={isDemo}>{children}</DeveloperShell>;
}
